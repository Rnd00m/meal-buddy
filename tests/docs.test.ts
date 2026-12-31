import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { createApp, toNodeListener } from "h3";
import docs from "../server/local-docs.ts";
import { writes, SPACE_HEADER, IDEMPOTENCY_HEADER } from "../shared/api.ts";

test("OpenAPI reste réservé au développement local", async (t) => {
  const previous = process.env.NODE_ENV;
  const app = createApp();
  app.use(docs);
  const server = createServer(toNodeListener(app)).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api/docs/";
  for (const mode of ["production", "test", "", "development"]) {
    process.env.NODE_ENV = mode;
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
    for (const [name, { path, method }] of Object.entries(writes)) {
      const operation =
        paths[path.replace(/:(\w+)/g, "{$1}")][method.toLowerCase()];
      assert.equal(operation.operationId, name);
      for (const header of [SPACE_HEADER, IDEMPOTENCY_HEADER]) {
        const field = operation.parameters.find(
          (p: { in: string; name: string }) =>
            p.in === "header" && p.name === header,
        );
        assert.equal(field.required, header === SPACE_HEADER);
      }
    }
    assert.deepEqual(
      Object.keys(
        paths["/recipes/{id}"].patch.requestBody.content["application/json"]
          .schema.properties,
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
});
