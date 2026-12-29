import { randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { applyEdit, type Edit } from "../shared/basketEdits.ts";
import { clean } from "../shared/text.ts";
import type { Basket } from "../shared/model.ts";
import { operationFor, writes } from "../shared/api.ts";
import { type Book, records, conflict } from "./database/records.ts";

const HISTORY_LIMIT = 500;
export const basketActions = new Set([
  "check",
  "meal",
  "remove",
  "basket",
  "deleteBasket",
  "reorder",
  "manualItem",
]);
export async function changeBasket(
  book: Book,
  action: string,
  raw: Record<string, unknown>,
) {
  const operation = operationFor(action, raw);
  const input = writes[operation].schema.parse(raw);
  let basketId = "basket" in input ? input.basket : undefined;
  if (operation === "firstMeal") {
    const [last] = await book.tx
      .select({ id: records.id })
      .from(records)
      .where(
        and(book.inSpace, eq(records.kind, "baskets"), isNotNull(records.body)),
      )
      .orderBy(desc(records.created))
      .limit(1);
    basketId = last?.id;
  }
  if (!basketId) {
    if (!("title" in input)) conflict("Panier introuvable");
    basketId = await book.put("baskets", undefined, {
      title: input.title,
      meals: [],
      checked: [],
      defaultServings:
        "defaultServings" in input
          ? (input.defaultServings ?? undefined)
          : undefined,
    });
  }
  if (action === "deleteBasket") await book.put("baskets", basketId, null);
  else if (action !== "basket") {
    const basket = await book.get("baskets", basketId);
    const edit = await toEdit(book, basket, action, raw);
    const next = applyEdit(basket, {
      ...edit,
      basket: basketId,
      token: randomUUID(),
    });
    const { id, ...body } = next;
    await book.put("baskets", id, body);
  }
  return { basketId };
}
async function toEdit(
  book: Book,
  b: Basket,
  action: string,
  args: Record<string, unknown>,
): Promise<Edit> {
  switch (action) {
    case "manualItem": {
      const items = b.manualItems ?? [];
      const name = String(args.name).trim().replace(/\s+/g, " ");
      const original =
        typeof args.original === "string" ? args.original : undefined;
      if (original && !items.includes(original))
        conflict("Cet article a déjà été modifié ou retiré.");
      if (original || args.add) {
        if (items.some((n) => n !== original && clean(n) === clean(name))) {
          if (original) conflict("Cet article est déjà dans la liste.");
          return { kind: "manualItem", add: true, name };
        }
        if (!original && items.length >= HISTORY_LIMIT)
          conflict("Limite de 500 articles manuels atteinte.");
        book.current.history = [
          name,
          ...book.current.history.filter((n) => clean(n) !== clean(name)),
        ].slice(0, HISTORY_LIMIT);
      }
      return original
        ? { kind: "renameItem", name, original }
        : { kind: "manualItem", name, add: args.add === true };
    }
    case "check":
      return { kind: "check", ...writes.check.schema.parse(args) };
    case "reorder": {
      const { keys, checked } = writes.reorder.schema.parse(args);
      const unique = new Set(keys);
      if (
        unique.size !== keys.length ||
        (checked &&
          (keys.length !== b.checked.length ||
            b.checked.some((k) => !unique.has(k))))
      )
        conflict("La liste a changé. Réessayez le déplacement.");
      return { kind: "reorder", keys, checked };
    }
    default: {
      const previous = b.meals.find((m) => m.id === args.id)?.recipeId;
      if (args.id && !previous) conflict("Repas supprimé");
      if (action === "remove" && previous) return { kind: "remove", previous };
      const { count, recipeId } = writes.addMeal.schema.parse({
        ...args,
        basket: b.id,
      });
      await book.get("recipes", recipeId);
      if (b.meals.some((m) => m.recipeId === recipeId && m.id !== args.id))
        conflict("Cette recette est déjà dans le panier.");
      return { kind: "meal", previous, recipeId, count };
    }
  }
}
