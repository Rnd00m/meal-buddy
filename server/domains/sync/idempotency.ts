import { and, eq } from "drizzle-orm";
import type { ChangeResult, Operation } from "../../../shared/api.ts";
import type { Db } from "../../database/client.ts";
import { operations } from "../../database/schema/index.ts";
import { digest } from "../../ids.ts";
import { ensure } from "../../errors.ts";
import type { Actor } from "../authorization/actor.ts";

// The write transaction locks the active book before checking the replay key.
export async function withIdempotency(
  db: Db,
  actor: Actor,
  operationId: Operation,
  input: unknown,
  token: string | undefined,
  run: () => Promise<ChangeResult>,
): Promise<ChangeResult> {
  if (!token) return run();
  const { person, space: book } = actor;
  const fingerprint = digest(JSON.stringify([operationId, input]));
  const [saved] = await db
    .select({
      result: operations.result,
      fingerprint: operations.fingerprint,
    })
    .from(operations)
    .where(
      and(
        eq(operations.token, token),
        eq(operations.person, person),
        eq(operations.book, book),
      ),
    );
  if (saved) {
    ensure(
      saved.fingerprint === fingerprint,
      "Conflit de synchronisation.",
      409,
    );
    return saved.result;
  }

  const result = await run();
  await db
    .insert(operations)
    .values({ person, book, token, fingerprint, result });
  return result;
}
