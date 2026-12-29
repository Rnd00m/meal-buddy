import { createClient } from "@supabase/supabase-js";
import type { Request, ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError, type Cookbook } from "../cookbook.ts";
import { postgresCookbook } from "./postgres.ts";
import type { PhotoStorage } from "../photos.ts";
function userClient(req: Request, guest = false) {
  const url = process.env.VITE_SUPABASE_URL,
    key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new ApiError(503, "CONFIG", "Service indisponible.");
  const token = req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!guest && !token) throw new ApiError(401, "AUTH", "Connexion requise.");
  const provider = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers: token ? { Authorization: "Bearer " + token } : {} },
  });
  return { token, provider };
}
export function photoStorage(req: Request): PhotoStorage {
  const bucket = userClient(req).provider.storage.from("meal-photos");
  return {
    async put(path, bytes) {
      const { error } = await bucket.upload(path, bytes, {
        contentType: "image/webp",
        cacheControl: "3600",
      });
      if (error)
        throw new ApiError(400, "UPLOAD", "Envoi de la photo impossible.");
    },
    async get(path) {
      const { data, error } = await bucket.download(path);
      if (error) throw new ApiError(404, "PHOTO", "Photo indisponible.");
      return Buffer.from(await data.arrayBuffer());
    },
    async remove(paths) {
      const { error } = await bucket.remove(paths);
      if (error) throw new ApiError(503, "STORAGE", "Nettoyage impossible.");
    },
  };
}
export async function connect(req: Request, guest: boolean): Promise<Cookbook> {
  const { token, provider } = userClient(req, guest);
  if (!guest && process.env.DATABASE_URL) {
    const { data, error } = await provider.auth.getUser(token);
    if (error || !data.user)
      throw new ApiError(401, "AUTH", "Session expirée.");
    return postgresCookbook(data.user.id);
  }
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error, status } = await provider.rpc(fn, args);
    if (error)
      throw new ApiError(
        status || 503,
        error.code,
        error.code === "P0001" ? error.message : "Service indisponible.",
      );
    return data;
  }
  return {
    sync: (known_space, since) => call("meal_sync", { known_space, since }),
    change: (act, args, expected) =>
      call("meal_change", { act, args, expected }),
    preview: (token) => call("meal_family_preview", { token }),
    signup: () => call("meal_issue_signup", {}),
  };
}
export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  const cause = error.cause ?? error;
  const failure =
    error instanceof ApiError
      ? error
      : error instanceof ZodError
        ? new ApiError(422, "INVALID_INPUT", "Données invalides.")
        : cause.code === "P0001"
          ? new ApiError(409, "P0001", cause.message)
          : error.status === 413
            ? new ApiError(413, "TOO_LARGE", "Requête trop grande.")
            : error.status === 400
              ? new ApiError(400, "BAD_REQUEST", "Requête invalide.")
              : new ApiError(
                  503,
                  "UNAVAILABLE",
                  "Service temporairement indisponible.",
                );
  res
    .status(failure.status)
    .json({ error: { code: failure.code, message: failure.message } });
};
