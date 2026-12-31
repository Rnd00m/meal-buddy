import express from "express";
import { API } from "../shared/api.ts";
import { cookbookRouter } from "./legacy/cookbook.ts";
import { handleError } from "./legacy/errors.ts";
import { build } from "vite";
import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { database } from "./database.ts";
import { photoRouter } from "./legacy/photos.ts";
import { examples } from "../server/seed.ts";

// Build only against loopback so tests can never write to the real project.
export async function browserBackend() {
  const temp = await mkdtemp(join(tmpdir(), "meal-buddy-test-"));
  const origin = "http://127.0.0.1:5197";
  await build({
    configFile: "vite.legacy.ts",
    envFile: false,
    logLevel: "error",
    define: {
      "import.meta.env.VITE_REALTIME": JSON.stringify("true"),
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(origin),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
        JSON.stringify("browser-test"),
    },
    build: { outDir: temp },
  });
  const { db, createUser, rpc, admin } = await database();
  const app = express();
  let uid = "";
  app.use(express.json(), express.static(temp));
  app.get("/api/v1/examples", (_, res) => res.json(examples));
  app.post("/auth/v1/logout", (_, res) => res.sendStatus(204));
  let invited = "";
  let invitedEmail = "";
  let confirmed = false;
  app.post("/auth/v1/signup", async (req, res) => {
    invited = await createUser(req.body.email, req.body.data);
    invitedEmail = req.body.email;
    confirmed = false;
    res.json({ id: invited, email: req.body.email, identities: [{}] });
  });
  app.post("/auth/v1/token", (req, res) => {
    res.set("X-Supabase-Api-Version", "2024-01-01");
    if (req.body.email === "admin@example.org") uid = admin;
    else if (invited && req.body.email === invitedEmail) {
      if (!confirmed)
        return res.status(400).json({
          code: "email_not_confirmed",
          message: "Email not confirmed",
        });
      uid = invited;
    } else
      return res.status(400).json({
        code: "invalid_credentials",
        message: "Invalid login credentials",
      });
    const user = {
      id: uid,
      email: req.body.email,
      user_metadata: req.body.data,
      aud: "authenticated",
      role: "authenticated",
    };
    const payload = Buffer.from(
      JSON.stringify({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString("base64url");
    res.json({
      user,
      access_token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".c2ln",
      refresh_token: "test",
      expires_in: 3600,
      token_type: "bearer",
    });
  });
  app.use(
    API,
    cookbookRouter(async () => ({
      sync: (known_space, since) =>
        rpc(uid, "meal_sync", { known_space, since }),
      change: (act, args, expected) =>
        rpc(uid, "meal_change", { act, args, expected }),
      signup: () => rpc(uid, "meal_issue_signup", {}),
      preview: (token) => rpc(uid, "meal_family_preview", { token }),
    })),
    handleError,
  );
  const uploads = new Map<string, Buffer>();
  app.use(
    API,
    photoRouter(() => ({
      async put(path, bytes) {
        if (!path.startsWith(uid + "/")) throw new Error("Wrong space");
        uploads.set(path, bytes);
        await db.query(
          "insert into storage.objects values ('meal-photos',$1)",
          [path],
        );
      },
      async get(path) {
        return uploads.get(path)!;
      },
      async remove(paths) {
        for (const path of paths) {
          await db.query("delete from storage.objects where name=$1", [path]);
          uploads.delete(path);
        }
      },
    })),
    handleError,
  );
  const server = app.listen(5197, "127.0.0.1");
  await once(server, "listening");
  return {
    async confirmAddress() {
      await db.query(
        "update auth.users set email_confirmed_at=now() where id=$1",
        [invited],
      );
      confirmed = true;
    },
    async savedBasket(title: string) {
      const current = await rpc(uid, "meal_sync", {});
      for (const row of current.changes)
        if (row.kind === "baskets" && row.body?.title === title)
          return row.body;
      throw new Error("Panier absent " + title);
    },
    async releaseUpdate() {
      await appendFile(join(temp, "sw.js"), "\n// Next deployment\n");
    },
    async remoteFavorite() {
      const current = await rpc(uid, "meal_sync", {});
      const recipe = current.changes.find((row) => row.kind === "recipes");
      if (!recipe) throw new Error("Recette absente");
      return rpc(uid, "meal_change", {
        act: "favorite",
        args: {
          id: recipe.id,
        },
        expected: current.space,
      });
    },
    async stop() {
      server.close();
      await db.close();
      await rm(temp, { recursive: true, force: true });
    },
  };
}
