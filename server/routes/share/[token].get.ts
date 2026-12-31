import {
  defineEventHandler,
  getRouterParam,
  setHeader,
  getQuery,
  createError,
} from "h3";
import { transaction } from "../../database/client.ts";
import { sharedRecipe } from "../../domains/shares/share.service.ts";
import { objects } from "../../adapters/storage.ts";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export default defineEventHandler(async (e) => {
  const token = getRouterParam(e, "token") ?? "";
  const recipe = await transaction(false, (db) =>
    sharedRecipe(db, token),
  ).catch(() => {
    throw createError({ statusCode: 404, statusMessage: "Not Found" });
  });
  setHeader(e, "Cache-Control", "private, no-store");
  setHeader(e, "Referrer-Policy", "no-referrer");
  setHeader(e, "X-Robots-Tag", "noindex");
  if (getQuery(e).image) {
    if (!recipe.image) throw createError({ statusCode: 404 });
    setHeader(e, "Content-Type", "image/webp");
    return objects().get(recipe.image);
  }
  setHeader(e, "Content-Type", "text/html; charset=utf-8");
  setHeader(
    e,
    "Content-Security-Policy",
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  );
  const title = escape(recipe.title),
    desc = escape(recipe.description ?? recipe.category);
  const image = new URL(
    "/share/" + token + "?image=1",
    process.env.PUBLIC_ORIGIN || "http://127.0.0.1:5173",
  ).href;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">${recipe.image ? '<meta property="og:image" content="' + escape(image) + '">' : ""}
 <style>body{margin:auto;max-width:680px;background:#faf9f5;color:#263b2d;padding:24px;font:18px/1.6 system-ui}img{width:100%;border-radius:24px}a{display:inline-block;background:#256142;color:white;border-radius:20px;padding:10px 24px;text-decoration:none}p{white-space:pre-line}</style></head>
 <body><small>MEAL BUDDY · ${recipe.servings} portions · ${recipe.minutes} min</small><h1>${title}</h1>${recipe.image ? '<img src="?image=1" alt="">' : ""}<p>${desc}</p>
 <a href="/#copy/${token}">Ouvrir pour copier dans mon carnet</a>
 <h2>Ingrédients</h2><ul>${recipe.ingredients.map((i) => "<li>" + escape([i.qty, i.unit, i.name].filter(Boolean).join(" ")) + "</li>").join("")}</ul><h2>Préparation</h2><p>${escape(recipe.steps)}</p></body></html>`;
});
