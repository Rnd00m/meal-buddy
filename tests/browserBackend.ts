import express from "express";
import { build } from "vite";
import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { database } from "./database.ts";
import { maxPhotoBytes } from "../shared/photos.ts";
import { examples } from "../server/seed.ts";

// Build only against loopback so tests can never write to the real project.
export async function browserBackend() {
  const temp = await mkdtemp(join(tmpdir(), "meal-buddy-test-"));
  const origin = "http://127.0.0.1:5197";
  await build({
    envFile: false,
    logLevel: "error",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(origin),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
        JSON.stringify("browser-test"),
    },
    build: { outDir: temp },
  });
  const { db, register, rpc, admin } = await database();
  const app = express();
  let uid = "";
  app.use(express.json(), express.static(temp));
  app.get("/api/examples", (_, res) => res.json(examples));
  app.post("/auth/v1/logout", (_, res) => res.sendStatus(204));
  let invited = "";
  let confirmed = false;
  app.post("/auth/v1/signup", async (req, res) => {
    const token = req.body.data?.signup_invitation;
    if (!token) return res.sendStatus(400);
    invited = await register(req.body.email, req.body.data.name, token);
    await db.query(
      "update auth.users set email_confirmed_at=null where id=$1",
      [invited],
    );
    res.json({ id: invited, email: req.body.email, identities: [{}] });
  });
  app.post("/auth/v1/token", (req, res) => {
    res.set("X-Supabase-Api-Version", "2024-01-01");
    if (req.body.email === "admin@example.org") uid = admin;
    else if (invited && req.body.email === "anne@example.org") {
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
  app.post("/rest/v1/rpc/:fn", async (req, res) => {
    try {
      res.json(await rpc(uid, req.params.fn, req.body));
    } catch (e) {
      console.error(e);
      res.status(400).json({ message: String(e), code: "P0001" });
    }
  });
  const uploads = new Map<string, Buffer>();
  app.post(
    "/storage/v1/object/meal-photos/:space/:file",
    express.raw({
      type: "multipart/form-data",
      limit: maxPhotoBytes + 20 * 1024,
    }),
    async (req, res) => {
      const form = await new Response(req.body, {
        headers: { "content-type": req.headers["content-type"]! },
      }).formData();
      const blob = form.get("") as File;
      const path = req.params.space + "/" + req.params.file;
      if (
        blob?.type !== "image/webp" ||
        blob.size > maxPhotoBytes ||
        req.params.space !== uid
      ) {
        res.sendStatus(400);
        return;
      }
      uploads.set(path, Buffer.from(await blob.arrayBuffer()));
      await db.query("insert into storage.objects values ('meal-photos',$1)", [
        path,
      ]);
      res.json({ Key: "meal-photos/" + path });
    },
  );
  app.get("/storage/v1/object/meal-photos/:space/:file", (req, res) => {
    res
      .type("image/webp")
      .send(uploads.get(req.params.space + "/" + req.params.file));
  });
  app.delete("/storage/v1/object/meal-photos", async (req, res) => {
    for (const path of req.body.prefixes) {
      await db.query("delete from storage.objects where name=$1", [path]);
      uploads.delete(path);
    }
    res.json([]);
  });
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
      return current.changes.find(
        (row: { kind: string; body: { title: string } }) =>
          row.kind === "baskets" && row.body?.title === title,
      )?.body;
    },
    async releaseUpdate() {
      await appendFile(join(temp, "sw.js"), "\n// Next deployment\n");
    },
    async remoteFavorite() {
      const current = await rpc(uid, "meal_sync", {});
      return rpc(uid, "meal_change", {
        act: "favorite",
        args: {
          id: current.changes.find(
            (row: { kind: string }) => row.kind === "recipes",
          ).id,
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
