import { and, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { media } from "../../database/schema/index.ts";
import { required } from "../../errors.ts";

export async function requirePhoto(db: Db, book: string, key: string) {
  required(
    await db
      .select({ id: media.id })
      .from(media)
      .where(and(eq(media.book, book), eq(media.objectKey, key))),
  );
}

export async function insertPhoto(
  db: Db,
  book: string,
  id: string,
  objectKey: string,
  sha256: string,
  size: number,
  createdBy: string,
) {
  await db.insert(media).values({
    book,
    id,
    objectKey,
    sha256,
    size,
    createdBy,
    mimeType: "image/webp",
  });
}
