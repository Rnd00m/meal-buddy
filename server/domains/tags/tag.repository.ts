import { and, desc, eq } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { tags, changes, recipeTags } from "../../database/schema/index.ts";
import type { RecipeTag } from "../../../shared/model.ts";
import { ensure } from "../../errors.ts";

export async function listTags(db: Db, book: string): Promise<RecipeTag[]> {
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      color: tags.color,
      position: tags.position,
    })
    .from(tags)
    .innerJoin(
      changes,
      and(eq(changes.id, tags.id), eq(changes.book, tags.book)),
    )
    .where(and(eq(tags.book, book), eq(changes.deleted, false)))
    .orderBy(desc(changes.created));
  return rows.map((t) => ({ ...t, position: t.position ?? undefined }));
}

export async function insertTag(db: Db, book: string, tag: RecipeTag) {
  await db.insert(tags).values({
    book,
    id: tag.id,
    name: tag.name,
    color: tag.color,
    position: tag.position,
  });
}

function inBook(book: string, id: string) {
  return and(eq(tags.book, book), eq(tags.id, id));
}

export async function updateTag(db: Db, book: string, tag: RecipeTag) {
  const [updated] = await db
    .update(tags)
    .set({ name: tag.name, color: tag.color })
    .where(inBook(book, tag.id))
    .returning({ id: tags.id });
  ensure(updated);
}

export async function deleteTag(db: Db, book: string, id: string) {
  const [deleted] = await db
    .delete(tags)
    .where(inBook(book, id))
    .returning({ id: tags.id });
  ensure(deleted);
}

export async function setPosition(
  db: Db,
  book: string,
  id: string,
  position: number,
) {
  await db.update(tags).set({ position }).where(inBook(book, id));
}

export async function recipesWithTag(db: Db, book: string, id: string) {
  const rows = await db
    .select({ id: recipeTags.recipe })
    .from(recipeTags)
    .where(and(eq(recipeTags.book, book), eq(recipeTags.tag, id)));
  return rows.map((row) => row.id);
}
