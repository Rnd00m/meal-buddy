import assert from "node:assert/strict";
import { test } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { openApi } from "../server/openapi.ts";
import { writes } from "../shared/api.ts";

test("Chaque opération OpenAPI possède une route Nitro explicite et réciproquement", async () => {
  const root = "server/api/v1/";
  const files = await readdir(root, { recursive: true });
  const actual = [];
  for (const file of files.filter((f) => f.endsWith(".ts"))) {
    assert.ok(!file.includes("..."), file);
    const match = file
      .replaceAll("\\", "/")
      .match(/^(.+)\.(get|put|post|patch|delete)\.ts$/);
    assert.ok(match, file);
    const [, path, method] = match;
    const route =
      "/" + path.replace(/\/index$/, "").replace(/\[(\w+)\]/g, "{$1}");
    actual.push(method + " " + route);
  }
  const { paths } = openApi();
  const expected = Object.entries(paths).flatMap(([path, ops]) =>
    Object.keys(ops).map((method) => method + " " + path),
  );
  assert.deepEqual(actual.sort(), expected.sort());
  for (const [op, { path, method, operationId }] of Object.entries(writes)) {
    const file =
      path.slice(1).replace(/:(\w+)/g, "[$1]") +
      (path.slice(1).includes("/") ? "" : "/index") +
      "." +
      method.toLowerCase() +
      ".ts";
    const source = await readFile(root + file, "utf8");
    assert.equal(operationId, op);
    assert.ok(source.includes("writes." + op + ","), file);
  }
});
