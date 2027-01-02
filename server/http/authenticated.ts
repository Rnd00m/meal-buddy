import { getHeader, getRouterParams, type H3Event } from "h3";
import { z } from "zod";
import {
  SPACE_HEADER,
  IDEMPOTENCY_HEADER,
  type ChangeResult,
  type Operation,
} from "../../shared/api.ts";
import { identity } from "../adapters/auth.ts";
import { transaction, type Db } from "../database/client.ts";
import { getCurrentActor, type Actor } from "../domains/authorization/actor.ts";
import { withIdempotency } from "../domains/sync/idempotency.ts";
import { defineApi, readJson } from "./api.ts";

type Context = { db: Db; actor: Actor; event: H3Event };
type Handler<T, C = Context> = (context: C) => Promise<T> | T;

export function defineAuthenticatedHandler<T>(handler: Handler<T>) {
  return defineApi(async (event) => {
    const { subject, email } = await identity(event);
    return transaction(false, async (db) => {
      const actor = await getCurrentActor(db, subject);
      return handler({ db, actor: { ...actor, email }, event });
    });
  });
}

export function defineWriteHandler<T>(
  handler: Handler<T, Context & { body: Record<string, unknown> }>,
  { requireSpace = true, binary = false } = {},
) {
  return defineApi(async (event) => {
    const { subject, email } = await identity(event);
    const expected = requireSpace
      ? z.uuidv7().parse(getHeader(event, SPACE_HEADER))
      : undefined;
    const body = binary ? {} : await readJson(event);
    return transaction(true, async (db) => {
      const actor = await getCurrentActor(db, subject, expected);
      return handler({ db, actor: { ...actor, email }, event, body });
    });
  });
}

// The contract supplies validation and a stable replay ID. The route calls its service directly.
export function defineMutationHandler<Input>(
  contract: { operationId: Operation; schema: z.ZodType<Input> },
  handler: (context: Context & { input: Input }) => Promise<ChangeResult>,
) {
  return defineWriteHandler(({ db, actor, event, body }) => {
    const params = getRouterParams(event, { decode: true });
    const input = contract.schema.parse({ ...body, ...params });
    const token = z
      .uuidv7()
      .optional()
      .parse(getHeader(event, IDEMPOTENCY_HEADER));
    return withIdempotency(db, actor, contract.operationId, input, token, () =>
      handler({ db, actor, event, input }),
    );
  });
}
