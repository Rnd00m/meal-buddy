import { z } from "zod";
import type { Storage } from "../../../server/adapters/storage.ts";
import { sql, digest, ensure, rows, type Db } from "./sql.ts";
const manifest = z.array(
  z.object({
    key: z.string(),
    owner: z.string().nullable(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
);
// The manifest must come from the independent backup, never the restored bucket.
export async function compareMedia(
  db: Db,
  files: Pick<Storage, "get">,
  input: unknown,
) {
  const backup = manifest.parse(input);
  const expected = new Map(backup.map((f) => [f.key, f]));
  const media = await rows(db, sql`select id,object_key from media`);
  const objects = await rows<{ name: string; owner: string | null }>(
    db,
    sql`select name,coalesce(to_jsonb(o)->>'owner_id',to_jsonb(o)->>'owner') as owner from storage.objects o where bucket_id='meal-photos'`,
  );
  const owners = new Map(objects.map((o) => [o.name, o.owner]));
  ensure(
    expected.size === backup.length &&
      objects.length === owners.size &&
      owners.size === media.length &&
      media.length === backup.length,
    "Inventaire divergent",
  );
  let bytes = 0;
  for (const f of media) {
    const original = expected.get(f.object_key);
    ensure(
      original && owners.get(f.object_key) === original.owner,
      "Propriétaire ou objet inattendu",
    );
    const content = await files.get(f.object_key);
    ensure(
      content.length && digest(content) === original.sha256,
      "Octets divergents",
    );
    bytes += content.length;
    await db.execute(
      sql`update media set sha256=${original.sha256} where id=${f.id}`,
    );
  }
  return { checked: media.length, bytes };
}
