import assert from "node:assert/strict";
import test from "node:test";
import {
  projectBaskets,
  resolveEdit,
  type BasketEdit,
} from "../src/services/basketEdits.ts";
import type { Basket } from "../shared/model.ts";

const basket: Basket = { id: "week", title: "Week", meals: [], checked: [] };
test("offline rename preserves position, checks and is safe to replay", () => {
  const original = {
    ...basket,
    manualItems: ["café", "sel"],
    checked: ["manual:café"],
    shoppingOrder: ["manual:sel", "manual:café"],
  };
  const edit: BasketEdit = {
    kind: "renameItem",
    original: "café",
    name: "thé",
    basket: basket.id,
    token: "rename",
  };
  const [updated] = projectBaskets([original], [edit]);
  assert.deepEqual(updated.manualItems, ["thé", "sel"]);
  assert.deepEqual(updated.checked, ["manual:thé"]);
  assert.deepEqual(updated.shoppingOrder, ["manual:sel", "manual:thé"]);
  assert.equal(resolveEdit(updated, [], edit), undefined);
  assert.throws(() => resolveEdit(original, [], { ...edit, name: "Sel" }));
});
const add: BasketEdit = {
  kind: "meal",
  token: "local",
  basket: basket.id,
  recipeId: "soup",
  count: 2,
};

test("offline portions follow a new meal when the database assigns an ID", () => {
  const resize: BasketEdit = {
    ...add,
    previous: "soup",
    count: 4,
    token: "resize",
  };
  const other = { ...basket, id: "other" };
  const [local, untouched] = projectBaskets([basket, other], [add, resize]);
  assert.equal(untouched, other);
  assert.deepEqual(basket.meals, []);
  assert.deepEqual(local.meals, [{ id: "local", recipeId: "soup", count: 4 }]);
  const remote = {
    ...basket,
    meals: [{ id: "server", recipeId: "soup", count: 2 }],
  };
  assert.equal(resolveEdit(remote, [], add), undefined);
  assert.deepEqual(resolveEdit(remote, [], resize)?.args, {
    basket: "week",
    id: "server",
    recipeId: "soup",
    count: 4,
  });
  assert.throws(() => resolveEdit(undefined, [], add), /supprimé/);
  assert.throws(() => resolveEdit(basket, [], resize), /retiré/);
});

test("reordering checked items preserves family changes and ignores removed items", () => {
  const remote = { ...basket, checked: ["a", "b", "new"] };
  const reorder: BasketEdit = {
    kind: "reorder",
    token: "order",
    basket: "week",
    checked: true,
    keys: ["b", "deleted", "a"],
  };
  const [result] = projectBaskets([remote], [reorder]);
  assert.deepEqual(result.checked, ["b", "a", "new"]);
  assert.equal(resolveEdit(result, [], reorder), undefined);
  assert.throws(
    () =>
      resolveEdit(remote, [], {
        kind: "check",
        basket: "week",
        token: "check",
        checked: true,
        key: "missing",
      }),
    /ne figure plus/,
  );
});
