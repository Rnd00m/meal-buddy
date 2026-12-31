import { defineEventHandler, createError, getHeader, setHeader } from "h3";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { openApi } from "./openapi.ts";
const resolve = createRequire(import.meta.url).resolve;
export default defineEventHandler(async (e) => {
  const host = getHeader(e, "host")?.split(":")[0];
  if (
    process.env.NODE_ENV !== "development" ||
    !["localhost", "127.0.0.1"].includes(host ?? "") ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      e.node.req.socket.remoteAddress ?? "",
    ) ||
    ["forwarded", "x-forwarded-host", "x-forwarded-for"].some((name) =>
      getHeader(e, name),
    )
  )
    throw createError({ statusCode: 404 });
  setHeader(e, "Cache-Control", "private, no-store");
  setHeader(
    e,
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  );
  const asset = e.path.split("?")[0].replace(/^\/api\/docs/, "");
  if (asset === "/openapi.json") return openApi();
  if (asset === "/swagger-ui.css" || asset === "/swagger-ui-bundle.js") {
    setHeader(
      e,
      "Content-Type",
      asset.endsWith(".js") ? "application/javascript" : "text/css",
    );
    return readFile(resolve("swagger-ui-dist" + asset));
  }
  if (asset === "/init.js") {
    setHeader(e, "Content-Type", "application/javascript");
    return 'SwaggerUIBundle({url:"/api/docs/openapi.json",dom_id:"#swagger-ui",validatorUrl:null,persistAuthorization:false,deepLinking:true})';
  }
  if (asset && asset !== "/") throw createError({ statusCode: 404 });
  setHeader(e, "Content-Type", "text/html; charset=utf-8");
  return '<!doctype html><html lang="fr"><head><title>Meal Buddy API</title><link rel="stylesheet" href="/api/docs/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="/api/docs/swagger-ui-bundle.js"></script><script src="/api/docs/init.js"></script></body></html>';
});
