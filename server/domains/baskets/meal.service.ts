import { applyEdit } from "../../../shared/basketEdits.ts";
import type { Basket, Meal } from "../../../shared/model.ts";
import type { Db } from "../../database/client.ts";
import { v7 } from "../../ids.ts";
import { ensure } from "../../errors.ts";
import type { Actor } from "../authorization/actor.ts";
import { touch } from "../sync/snapshot.ts";
import { emptyBasket } from "./basket.service.ts";
import {
  getBasket,
  latestBasketId,
  insertBasket,
  replaceMeals,
  clearChecks,
} from "./basket.repository.ts";

type Selection = Pick<Meal, "recipeId" | "count">;

export async function addMealToLatestBasket(
  db: Db,
  actor: Actor,
  input: Selection & { title: string },
) {
  const latest = await latestBasketId(db, actor.space);
  if (latest) return addMeal(db, actor, { ...input, basket: latest });
  const basket = withMeal(emptyBasket(input.title), input);
  await insertBasket(db, actor.space, basket, actor.person);
  return {
    basketId: basket.id,
    stamp: await touch(db, actor.space, "baskets", basket.id),
  };
}

export async function addMeal(
  db: Db,
  actor: Actor,
  input: Selection & { basket: string },
) {
  const basket = await getBasket(db, actor.space, input.basket);
  return saveMeals(db, actor.space, withMeal(basket, input));
}

export async function updateMeal(
  db: Db,
  actor: Actor,
  input: Selection & { basket: string; id: string },
) {
  const basket = await getBasket(db, actor.space, input.basket);
  const previous = findMeal(basket, input.id);
  return saveMeals(db, actor.space, withMeal(basket, input, previous));
}

export async function removeMeal(
  db: Db,
  actor: Actor,
  basketId: string,
  id: string,
) {
  const basket = await getBasket(db, actor.space, basketId);
  const previous = findMeal(basket, id);
  const next = applyEdit(basket, {
    kind: "remove",
    previous: previous.recipeId,
    basket: basketId,
    token: v7(),
  });
  return saveMeals(db, actor.space, next);
}

function findMeal(basket: Basket, id: string) {
  const meal = basket.meals.find((item) => item.id === id);
  ensure(meal, "Repas supprimé.", 409);
  return meal;
}

function withMeal(
  basket: Basket,
  { recipeId, count }: Selection,
  previous?: Meal,
) {
  ensure(
    !basket.meals.some(
      (meal) => meal.recipeId === recipeId && meal.id !== previous?.id,
    ),
    "Recette déjà présente.",
    409,
  );
  return applyEdit(basket, {
    kind: "meal",
    basket: basket.id,
    token: v7(),
    previous: previous?.recipeId,
    recipeId,
    count,
  });
}

async function saveMeals(db: Db, book: string, basket: Basket) {
  await replaceMeals(db, book, basket);
  await clearChecks(db, basket.id);
  return {
    basketId: basket.id,
    stamp: await touch(db, book, "baskets", basket.id),
  };
}
