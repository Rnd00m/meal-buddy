import { existsSync } from "node:fs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { createClient } from "@supabase/supabase-js";
import { importRecipe } from "./import.ts";
import { examples } from "./seed.ts";

const production = process.env.NODE_ENV === "production";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const auth =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }).auth
    : null;
const app = express();
app.get("/api/examples", (_req, res) => {
  res.json(examples);
});
app.post(
  "/api/import",
  rateLimit({ windowMs: 60000, limit: 12 }),
  express.json({ limit: "8kb" }),
  async (req, res) => {
    const token = req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!auth || !token) {
      res
        .status(401)
        .json({ message: "Connectez-vous pour importer une recette." });
      return;
    }
    try {
      const { data, error } = await auth.getUser(token);
      if (error || !data.user) {
        res.status(401).json({ message: "Session expirée. Reconnectez-vous." });
        return;
      }
      res.json(await importRecipe(req.body.url));
    } catch {
      res.status(400).json({
        message:
          "Import impossible. Vérifiez le lien HTTPS ou saisissez la recette manuellement.",
      });
    }
  },
);
if (production) app.use(express.static("dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({ server: { middlewareMode: true } })
    ).middlewares,
  );
app.listen(Number(process.env.PORT || 5173), "127.0.0.1", () =>
  console.log("Meal Buddy prêt"),
);
