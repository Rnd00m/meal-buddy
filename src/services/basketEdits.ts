import { manualKey, shopping, type Basket, type Card } from "@shared/model";
import { clean } from "@shared/text";

// A recipe can occur only once in a basket. Its ID stays stable when Supabase
// assigns the definitive meal ID after an offline addition.
export type Edit =
  | { kind: "renameItem"; original: string; name: string }
  | { kind: "manualItem"; name: string; add: boolean }
  | { kind: "check"; key: string; checked: boolean }
  | { kind: "reorder"; keys: string[]; checked: boolean }
  | { kind: "meal"; previous?: string; recipeId: string; count: number }
  | { kind: "remove"; previous: string };
export type BasketEdit = Edit & { basket: string; token: string };

function checkedOrder(checked: string[], order: string[]) {
  const remaining = new Set(checked);
  return [...order.filter((key) => remaining.delete(key)), ...remaining];
}

export function applyEdit(basket: Basket, edit: BasketEdit): Basket {
  switch (edit.kind) {
    case "renameItem": {
      const items = basket.manualItems ?? [];
      if (
        !items.includes(edit.original) ||
        items.some((n) => n !== edit.original && clean(n) === clean(edit.name))
      )
        return basket;
      const rename = (key: string) =>
        key === manualKey(edit.original) ? manualKey(edit.name) : key;
      return {
        ...basket,
        manualItems: items.map((n) => (n === edit.original ? edit.name : n)),
        checked: basket.checked.map(rename),
        shoppingOrder: basket.shoppingOrder?.map(rename),
      };
    }
    case "manualItem": {
      const items = basket.manualItems ?? [];
      if (edit.add) {
        if (items.some((name) => clean(name) === clean(edit.name)))
          return basket;
        return { ...basket, manualItems: [...items, edit.name] };
      }
      const key = manualKey(edit.name);
      return {
        ...basket,
        manualItems: items.filter((name) => name !== edit.name),
        checked: basket.checked.filter((k) => k !== key),
        shoppingOrder: basket.shoppingOrder?.filter((k) => k !== key),
      };
    }
    case "check": {
      const checked = basket.checked.filter((key) => key !== edit.key);
      if (edit.checked) checked.push(edit.key);
      return { ...basket, checked };
    }
    case "reorder":
      return edit.checked
        ? { ...basket, checked: checkedOrder(basket.checked, edit.keys) }
        : { ...basket, shoppingOrder: edit.keys };
    case "remove":
      return {
        ...basket,
        meals: basket.meals.filter((m) => m.recipeId !== edit.previous),
        checked: [],
      };
    case "meal": {
      const previous = basket.meals.find((m) => m.recipeId === edit.previous);
      const meal = {
        id: previous?.id ?? edit.token,
        recipeId: edit.recipeId,
        count: edit.count,
      };
      if (!previous && basket.meals.some((m) => m.recipeId === edit.recipeId))
        return basket;
      const meals = previous
        ? basket.meals.map((m) => (m === previous ? meal : m))
        : [...basket.meals, meal];
      return { ...basket, meals, checked: [] };
    }
  }
}

export function projectBaskets(baskets: Basket[], edits: BasketEdit[]) {
  if (!edits.length) return baskets;
  const byId = new Map(baskets.map((b) => [b.id, b]));
  for (const edit of edits) {
    const basket = byId.get(edit.basket);
    if (basket) byId.set(edit.basket, applyEdit(basket, edit));
  }
  return [...byId.values()];
}

// Resolve against fresh server data. Retrying an acknowledged request must not
// add a duplicate meal, clear somebody else's checks, or resurrect deleted items.
export function resolveEdit(
  b: Basket | undefined,
  recipes: Card[],
  edit: BasketEdit,
) {
  if (!b)
    throw new Error(
      "Ce panier a été supprimé depuis votre dernière connexion.",
    );
  const basket = b.id;
  const act = edit.kind;
  switch (edit.kind) {
    case "renameItem": {
      const items = b.manualItems ?? [];
      if (!items.includes(edit.original)) {
        if (items.includes(edit.name)) return;
        throw new Error("Cet article a déjà été modifié ou retiré.");
      }
      if (
        items.some((n) => n !== edit.original && clean(n) === clean(edit.name))
      )
        throw new Error("Cet article est déjà dans la liste.");
      return {
        act: "manualItem",
        args: { basket, original: edit.original, name: edit.name },
      };
    }
    case "manualItem":
      if (
        edit.add
          ? b.manualItems?.some((name) => clean(name) === clean(edit.name))
          : !b.manualItems?.includes(edit.name)
      )
        return;
      return { act, args: { basket, name: edit.name, add: edit.add } };
    case "check":
      if (b.checked.includes(edit.key) === edit.checked) return;
      if (edit.checked && !shopping(b, recipes).some((i) => i.key === edit.key))
        throw new Error("Cet article ne figure plus dans la liste de courses.");
      return { act, args: { basket, key: edit.key, checked: edit.checked } };
    case "reorder": {
      const keys = edit.checked
        ? checkedOrder(b.checked, edit.keys)
        : edit.keys;
      if (
        !keys.length ||
        JSON.stringify(keys) ===
          JSON.stringify(edit.checked ? b.checked : b.shoppingOrder)
      )
        return;
      return { act, args: { basket, keys, checked: edit.checked } };
    }
    case "remove": {
      const meal = b.meals.find((m) => m.recipeId === edit.previous);
      if (!meal) return;
      return { act, args: { basket, id: meal.id } };
    }
    case "meal": {
      const { previous, recipeId, count } = edit;
      const current = b.meals.find((m) => m.recipeId === recipeId);
      const prior = b.meals.find((m) => m.recipeId === previous);
      if (current?.count === count && (!prior || prior === current)) return;
      if (previous && !prior)
        throw new Error("Le repas à modifier a été retiré du panier.");
      if (current && current !== prior)
        throw new Error("Cette recette est déjà dans le panier.");
      return { act, args: { basket, id: prior?.id, recipeId, count } };
    }
  }
}
