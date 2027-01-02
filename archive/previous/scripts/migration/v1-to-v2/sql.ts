import { sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../server/database/client.ts";
import { ensure } from "../../../server/errors.ts";
export { ensure, sql, type Db };
export { guard } from "../../../server/database/client.ts";
export { digest, v7 } from "../../../server/ids.ts";
export async function rows<T = Record<string, string>>(
  db: Db,
  q: SQL,
): Promise<T[]> {
  return ((await db.execute(q)) as unknown as { rows: T[] }).rows;
}
export async function one<T = Record<string, string>>(db: Db, q: SQL) {
  const result = await rows<T>(db, q);
  ensure(result.length === 1, "Ressource absente ou ambiguë.", 404);
  return result[0];
}
