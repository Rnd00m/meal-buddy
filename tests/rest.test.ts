import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import express from "express";
import { cookbookRouter, type Cookbook } from "../server/cookbook.ts";
import { handleError } from "../server/infrastructure/provider.ts";
import { examples } from "../server/seed.ts";
import { API } from "../shared/api.ts";

test("REST : correspondance singulier/pluriel, favoris privés et validation avant écriture", async (t) => {
  const app = express();
  const space = randomUUID(),
    id = randomUUID();
  const backend: Cookbook = {
    async sync() {
      return {
        email: "me@example.org",
        name: "Test",
        family: "",
        members: [],
        space,
        revision: 1,
        stamp: randomUUID(),
        changes: [
          {
            id,
            kind: "recipes",
            created: 1,
            body: {
              ...examples[0],
              id,
              fans: ["other@example.org"],
              ingredients: [{ name: "chou", qty: 1, unit: "" }],
            },
          },
        ],
      };
    },
    async change() {
      throw new Error("Écriture inattendue");
    },
    async signup() {
      return "";
    },
    async preview() {
      return null;
    },
  };
  app.use(
    API,
    express.json(),
    cookbookRouter(async () => backend),
    handleError,
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port + API;
  const recipes = await (
    await fetch(url + "/ingredients/choux/recipes")
  ).json();
  assert.equal(recipes.length, 1);
  assert.equal(recipes[0].id, id);
  assert.equal(recipes[0].isFavorite, false);
  assert.ok(!("fans" in recipes[0]));
  const [item] = await (await fetch(url + "/ingredients?q=choux")).json();
  assert.deepEqual(item.recipeIds, [id]);
  assert.equal(
    (
      await fetch(url + "/recipes/" + id + "/favorite/toggle", {
        method: "POST",
      })
    ).status,
    422,
  );
});
