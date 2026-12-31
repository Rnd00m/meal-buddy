import { and, eq, notExists } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { media, photos, cleanup } from "../../database/schema/index.ts";
import type { Storage } from "../../adapters/storage.ts";

// Reference removal and queue insertion commit together. Only drain touches S3.
export async function schedule(db: Db, book: string, key: string) {
  const removed = await db
    .delete(media)
    .where(
      and(
        eq(media.book, book),
        eq(media.objectKey, key),
        notExists(
          db
            .select({ id: photos.media })
            .from(photos)
            .where(eq(photos.media, media.id)),
        ),
      ),
    )
    .returning({ objectKey: media.objectKey });
  if (removed.length)
    await db.insert(cleanup).values(removed).onConflictDoNothing();
}
export async function drain(db: Db, files: Storage) {
  const pending = await db
    .select({ key: cleanup.objectKey })
    .from(cleanup)
    .where(
      notExists(
        db
          .select({ id: media.id })
          .from(media)
          .where(eq(media.objectKey, cleanup.objectKey)),
      ),
    )
    .orderBy(cleanup.queued)
    .limit(10)
    .for("update", { skipLocked: true });
  for (const { key } of pending) {
    await files.remove(key);
    await db.delete(cleanup).where(eq(cleanup.objectKey, key));
  }
  return pending.length;
}
