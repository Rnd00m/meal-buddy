import { and, eq, isNotNull, sql } from "drizzle-orm";
import { writes } from "../shared/api.ts";
import type { RecipeTag } from "../shared/model.ts";
import { records, conflict, type Book } from "./database/records.ts";

export const tagActions = new Set([
  "saveTag",
  "deleteTag",
  "patchRecipeTags",
  "reorderTags",
]);
export async function changeTag(
  book: Book,
  action: string,
  args: Record<string, unknown>,
) {
  const { tx, inSpace } = book;
  const tags = await tx
    .select({ id: records.id, body: sql<Omit<RecipeTag, "id">>`body` })
    .from(records)
    .where(and(inSpace, eq(records.kind, "tags"), isNotNull(records.body)));
  const current = new Map(tags.map((t) => [t.id, t.body]));
  if (action === "patchRecipeTags") {
    const { id, added, removed } = writes.patchRecipeTags.schema.parse(args);
    const { id: recipe, ...body } = await book.get("recipes", id);
    if (
      added.some((t) => !current.has(t) || removed.includes(t)) ||
      new Set(added).size !== added.length
    )
      conflict("Tags invalides ou supprimés.");
    const tagIds = [...new Set([...(body.tagIds ?? []), ...added])].filter(
      (t) => !removed.includes(t),
    );
    if (tagIds.length > 50) conflict("Maximum 50 tags par recette.");
    await book.put("recipes", recipe, { ...body, tagIds });
    return { id };
  }
  if (action === "reorderTags") {
    const { ids } = writes.reorderTags.schema.parse(args);
    if (
      ids.length !== tags.length ||
      new Set(ids).size !== tags.length ||
      ids.some((id) => !current.has(id))
    )
      conflict("Les tags ont changé. Vérifiez la liste et réessayez.");
    for (const [index, id] of ids.entries()) {
      const tag = current.get(id)!;
      if (tag.position !== index + 1)
        await book.put("tags", id, { ...tag, position: index + 1 });
    }
    return {};
  }
  if (action === "deleteTag") {
    const { id } = writes.deleteTag.schema.parse(args);
    await book.put("tags", id, null);
    await tx
      .update(records)
      .set({
        revision: book.revision,
        body: sql`jsonb_set(body,'{tagIds}',(body->'tagIds') - ${id}::text)`,
      })
      .where(
        and(
          inSpace,
          eq(records.kind, "recipes"),
          sql`body->'tagIds' ? ${id}::text`,
        ),
      );
    return { id };
  }
  const id = typeof args.id === "string" ? args.id : undefined;
  const tag = writes.createTag.schema.parse(args);
  const name = tag.name.replace(/\s+/g, " ");
  if (
    tags.some(
      (t) => t.id !== id && t.body.name.toLowerCase() === name.toLowerCase(),
    )
  )
    conflict("Ce tag existe déjà.");
  return {
    id: await book.put("tags", id, {
      name,
      color: tag.color,
      position: id ? current.get(id)?.position : undefined,
    }),
  };
}
