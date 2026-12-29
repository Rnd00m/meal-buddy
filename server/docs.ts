import { Router, type Express } from "express";
import { fileURLToPath } from "node:url";
import { openApi } from "./openapi.ts";

export function mountDocs(app: Express) {
  if (process.env.NODE_ENV !== "development") return;
  const router = Router();
  const spec = openApi();
  router.use((req, res, next) => {
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress ?? "",
    );
    if (
      !local ||
      !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname) ||
      req.get("forwarded") ||
      req.get("x-forwarded-for") ||
      req.get("x-forwarded-host")
    )
      return res.sendStatus(404);
    res.set({
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    next();
  });
  router.get("/openapi.json", (_, res) => res.json(spec));
  const root = fileURLToPath(
    new URL(".", import.meta.resolve("swagger-ui-dist")),
  );
  for (const asset of ["swagger-ui.css", "swagger-ui-bundle.js"]) {
    router.get("/" + asset, (_, res) =>
      res.sendFile(asset, { root, cacheControl: false }),
    );
  }
  router.get("/init.js", (_, res) =>
    res.type("js").send(`SwaggerUIBundle({
 url:"/api/docs/openapi.json",dom_id:"#swagger-ui",validatorUrl:null,
 persistAuthorization:false,deepLinking:true,docExpansion:"list",displayRequestDuration:true
 });`),
  );
  router.get("/", (_, res) =>
    res.type("html").send(`<!doctype html>
 <html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Meal Buddy · API locale</title><link rel="stylesheet" href="/api/docs/swagger-ui.css"></head>
 <body style="margin:0"><div id="swagger-ui"></div>
 <script src="/api/docs/swagger-ui-bundle.js"></script><script src="/api/docs/init.js"></script></body></html>`),
  );
  router.use((_, res) => res.sendStatus(404));
  app.use("/api/docs", router);
}
