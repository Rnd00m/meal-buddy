import { z } from "zod";
import { MAX_IMPORT_URL_LENGTH } from "../../shared/importLimits.ts";
import { Fault, ensure } from "../errors.ts";
import { identity } from "../adapters/auth.ts";
import { transaction } from "../database/client.ts";
import { defineApi, readJson } from "./api.ts";
import { getCurrentActor } from "../domains/authorization/actor.ts";
import type { H3Event } from "h3";

const hits = new Map<string, number[]>();
export function defineImportHandler<T>(
  limit: number,
  run: (url: string, event: H3Event) => Promise<T>,
) {
  return defineApi(async (event) => {
    const { subject } = await identity(event);
    const url = z
      .url({ protocol: /^https$/ })
      .max(MAX_IMPORT_URL_LENGTH)
      .parse((await readJson(event, 8192)).url);
    const key = subject + event.path.split("?")[0];
    const now = Date.now();
    const times = (hits.get(key) ?? []).filter((t) => t > now - 60000);
    ensure(times.length < limit, "Trop de requêtes.", 429);
    hits.set(key, [...times, now]);
    await transaction(false, (db) => getCurrentActor(db, subject));
    try {
      return await run(url, event);
    } catch {
      throw new Fault(400, "Import impossible. Vérifiez le lien HTTPS.");
    }
  });
}
