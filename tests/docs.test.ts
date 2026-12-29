import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { mountDocs } from "../server/docs.ts";
import { writes } from "../shared/api.ts";
import app from "../server/api.ts";

async function serve(serverApp: express.Express) {
  const server = serverApp.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { server, base: "http://127.0.0.1:" + address.port + "/api/docs/" };
}
test("OpenAPI reste inaccessible hors développement et sur le point d’entrée déployé", async (t) => {
  const previous = process.env.NODE_ENV;
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  for (const mode of ["production", "test", "", "development"]) {
    process.env.NODE_ENV = mode;
    const instance = express();
    mountDocs(instance);
    const { server, base } = await serve(instance);
    t.after(() => {
      server.close();
    });
    const json = await fetch(base + "openapi.json");
    if (mode !== "development") {
      assert.equal(json.status, 404);
      assert.equal((await fetch(base)).status, 404);
      continue;
    }
    assert.equal(json.status, 200);
    assert.equal(json.headers.get("cache-control"), "private, no-store");
    const { paths, openapi } = await json.json();
    assert.equal(openapi, "3.1.0");
    for (const { path, method } of Object.values(writes)) {
      const operation =
        paths[path.replace(/:(\w+)/g, "{$1}")][method.toLowerCase()];
      assert.ok(
        operation.parameters.some(
          (p: { in: string; name: string }) =>
            p.in === "header" && p.name === "X-Cookbook",
        ),
      );
    }
    const edit = paths["/recipes/{id}"].patch;
    assert.deepEqual(
      Object.keys(
        edit.requestBody.content["application/json"].schema.properties,
      ),
      ["recipe"],
    );
    assert.deepEqual(paths["/health"].get.security, []);
    for (const path of [
      "",
      "init.js",
      "swagger-ui.css",
      "swagger-ui-bundle.js",
    ]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      await response.body?.cancel();
    }
    assert.equal(
      (await fetch(base, { headers: { "X-Forwarded-For": "203.0.113.1" } }))
        .status,
      404,
    );
  }
  const { base, server } = await serve(app);
  t.after(() => {
    server.close();
  });
  for (const path of ["", "openapi.json", "swagger-ui-bundle.js"])
    assert.equal((await fetch(base + path)).status, 404);
});
