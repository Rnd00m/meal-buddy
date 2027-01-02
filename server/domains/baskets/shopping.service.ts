import { applyEdit, type Edit } from "../../../shared/basketEdits.ts";
import { shopping, type Basket } from "../../../shared/model.ts";
import { clean } from "../../../shared/text.ts";
import type { Db } from "../../database/client.ts";
import { ensure } from "../../errors.ts";
import { v7 } from "../../ids.ts";
import type { Actor } from "../authorization/actor.ts";
import { touch } from "../sync/snapshot.ts";
import { listRecipes } from "../recipes/recipe.repository.ts";
import { getBasket, replaceShopping, remember } from "./basket.repository.ts";

const MAX_MANUAL_ITEMS = 500;

export async function getShoppingList(db: Db, actor: Actor, basketId: string) {
  const basket = await getBasket(db, actor.space, basketId);
  return shopping(basket, await listRecipes(db, actor));
}

export async function addShoppingItem(
  db: Db,
  actor: Actor,
  basketId: string,
  value: string,
) {
  const basket = await getBasket(db, actor.space, basketId);
  const name = validateItem(basket, value);
  await remember(db, actor.space, name);
  return saveShopping(db, actor.space, basket, {
    kind: "manualItem",
    name,
    add: true,
  });
}

export async function renameShoppingItem(
  db: Db,
  actor: Actor,
  basketId: string,
  original: string,
  value: string,
) {
  const basket = await getBasket(db, actor.space, basketId);
  ensure(basket.manualItems?.includes(original), "Article modifié.", 409);
  const name = validateItem(basket, value, original);
  await remember(db, actor.space, name);
  return saveShopping(db, actor.space, basket, {
    kind: "renameItem",
    name,
    original,
  });
}

export async function removeShoppingItem(
  db: Db,
  actor: Actor,
  basketId: string,
  value: string,
) {
  const basket = await getBasket(db, actor.space, basketId);
  return saveShopping(db, actor.space, basket, {
    kind: "manualItem",
    name: value.replace(/\s+/g, " "),
    add: false,
  });
}

export async function setItemChecked(
  db: Db,
  actor: Actor,
  input: { basket: string; key: string; checked: boolean },
) {
  const basket = await getBasket(db, actor.space, input.basket);
  return saveShopping(db, actor.space, basket, {
    kind: "check",
    key: input.key,
    checked: input.checked,
  });
}

export async function reorderShoppingList(
  db: Db,
  actor: Actor,
  input: { basket: string; keys: string[]; checked: boolean },
) {
  const basket = await getBasket(db, actor.space, input.basket);
  const { keys, checked } = input;
  const unique = new Set(keys);
  ensure(
    unique.size === keys.length &&
      (!checked ||
        (basket.checked.length === keys.length &&
          basket.checked.every((key) => unique.has(key)))),
    "Liste modifiée.",
    409,
  );
  return saveShopping(db, actor.space, basket, {
    kind: "reorder",
    keys,
    checked,
  });
}

function validateItem(basket: Basket, value: string, original?: string) {
  const name = value.replace(/\s+/g, " ");
  const items = basket.manualItems ?? [];
  const duplicate = items.some(
    (item) => item !== original && clean(item) === clean(name),
  );
  ensure(
    (original !== undefined || items.length < MAX_MANUAL_ITEMS) && !duplicate,
    "Article déjà présent ou limite atteinte.",
    409,
  );
  return name;
}

async function saveShopping(
  db: Db,
  book: string,
  basket: Basket,
  edit: Exclude<Edit, { kind: "meal" | "remove" }>,
) {
  const next = applyEdit(basket, { ...edit, basket: basket.id, token: v7() });
  await replaceShopping(db, next);
  return {
    basketId: basket.id,
    stamp: await touch(db, book, "baskets", basket.id),
  };
}
