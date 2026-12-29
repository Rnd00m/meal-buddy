import { existsSync } from "node:fs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { createClient } from "@supabase/supabase-js";
import { importPhoto } from "./photo.ts";
import { importRecipe } from "./import.ts";
import { PublisherRateLimit } from "./download.ts";
import { MAX_IMPORT_URL_LENGTH } from "../shared/importLimits.ts";
import { examples } from "./seed.ts";
import { API } from "../shared/api.ts";
import { cookbookRouter } from "./cookbook.ts";
import {
  connect,
  handleError,
  photoStorage,
} from "./infrastructure/provider.ts";
import { photoRouter } from "./photos.ts";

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
if (process.env.VERCEL) app.set("trust proxy", 1);
app.get(["/api/examples", API + "/examples"], (_req, res) => {
  res.json(examples);
});
const authorizeImport: express.RequestHandler = async (req, res, next) => {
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
  } catch {
    res.status(503).json({ message: "Authentification indisponible." });
    return;
  }
  if (
    typeof req.body?.url !== "string" ||
    req.body.url.length > MAX_IMPORT_URL_LENGTH
  ) {
    res.status(400).json({ message: "Lien invalide." });
    return;
  }
  next();
};
const parse = express.json({ limit: "8kb" });
app.post(
  ["/api/photo", API + "/imports/photo"],
  rateLimit({ windowMs: 60000, limit: 60 }),
  parse,
  authorizeImport,
  async (req, res) => {
    try {
      const webp = await importPhoto(req.body.url);
      res
        .set("Cache-Control", "private, no-store")
        .type("image/webp")
        .send(webp);
    } catch {
      res.status(400).json({
        message:
          "Photo inaccessible ou invalide. Remplacez le lien ou retirez la photo avant d’enregistrer.",
      });
    }
  },
);
app.post(
  ["/api/import", API + "/imports/recipe"],
  rateLimit({ windowMs: 60000, limit: 12 }),
  parse,
  authorizeImport,
  async (req, res) => {
    try {
      res.json(await importRecipe(req.body.url));
    } catch (error) {
      res.status(400).json({
        message:
          error instanceof PublisherRateLimit
            ? "Le site limite les requêtes. Réessayez plus tard ou importez la page enregistrée au format HTML."
            : "Import impossible. Vérifiez le lien HTTPS ou importez la page enregistrée au format HTML.",
      });
    }
  },
);

app.use(
  API,
  express.json({ limit: "1mb" }),
  photoRouter(photoStorage),
  cookbookRouter(connect),
  handleError,
);
export default app;
