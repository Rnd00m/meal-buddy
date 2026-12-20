import express from "express";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { DatabaseSync } from "node:sqlite";
import {
  randomUUID as id,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { homedir } from "node:os";
import { z } from "zod";
import {
  label,
  recipe,
  portions,
  shopping,
  type State,
} from "../shared/model.ts";
import { importRecipe } from "./import.ts";
import { examples } from "./seed.ts";
import { passwordChecks, passwordMaxLength } from "../shared/password.ts";

const db = new DatabaseSync(
  process.env.DB_FILE ?? homedir() + "/.meal-buddy.sqlite",
);
db.exec(`CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,name TEXT,salt TEXT,hash BLOB,home TEXT,space TEXT);
CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,email TEXT,space TEXT,expires INTEGER)`);
const sql = (query: string) => db.prepare(query);
const week = 604800000;
const token = () => randomBytes(32).toString("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, maxmem: 160 * 1024 ** 2 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
type Space = Pick<State, "family" | "recipes" | "baskets">;
const production = process.env.NODE_ENV === "production";
const app = express();
app.use(
  "/api",
  cookies(),
  express.json({ limit: "512kb" }),
  rateLimit({ windowMs: 60000, limit: 200 }),
);
app.use(
  ["/api/login", "/api/register", "/api/import"],
  rateLimit({ windowMs: 60000, limit: 12 }),
);
app.all("/api/:action", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const action = req.params.action;
  const fail = (message: string, status = 400) =>
    res.status(status).json({ message });
  if (
    action !== "state" &&
    (req.method !== "POST" || !req.is("application/json"))
  )
    return fail("Requête invalide");
  const body = req.body ?? {};
  const session = req.cookies.sid;
  if (action === "register" || action === "login") {
    const email = emailSchema.parse(body.email);
    const password = z.string().max(passwordMaxLength).parse(body.password);
    if (action === "register") {
      const missing = passwordChecks(password).filter((check) => !check.met);
      if (missing.length) {
        return fail(
          "Critères du mot de passe manquants — " +
            missing.map((check) => check.label).join(", "),
        );
      }
    } else if (password.length < 10) return fail("Identifiants incorrects");
    const user = sql("SELECT * FROM users WHERE email=?").get(email);
    const salt = String(user?.salt ?? token());
    const hash = await derive(password, salt);
    if (action === "register") {
      const name = label.parse(body.name);
      const home = id();
      if (
        !sql("INSERT OR IGNORE INTO users VALUES(?,?,?,?,?,?)").run(
          email,
          name,
          salt,
          hash,
          home,
          home,
        ).changes
      )
        return fail("Adresse déjà utilisée");
      sql("INSERT INTO spaces VALUES(?,?)").run(
        home,
        JSON.stringify({ family: "", recipes: [], baskets: [] }),
      );
    } else if (!user || !timingSafeEqual(hash, user.hash as Uint8Array))
      return fail("Identifiants incorrects");
    const sid = token();
    sql("DELETE FROM sessions WHERE expires<?").run(Date.now());
    sql("INSERT INTO sessions VALUES(?,?,?)").run(
      sid,
      email,
      Date.now() + week,
    );
    res.cookie("sid", sid, {
      sameSite: "lax",
      httpOnly: true,
      secure: production,
      maxAge: week,
    });
    return res.json({});
  }
  if (action === "logout") {
    sql("DELETE FROM sessions WHERE token=?").run(session ?? "");
    return res.clearCookie("sid").json({});
  }
  const user = sql(
    "SELECT u.* FROM users u JOIN sessions s ON s.email=u.email WHERE token=? AND expires>?",
  ).get(session ?? "", Date.now());
  if (!user)
    return action === "state"
      ? res.json({
          name: "",
          email: "",
          family: "",
          members: [],
          recipes: examples,
          baskets: [],
        })
      : fail("Connectez-vous pour continuer", 401);
  const { email, name, home, space } = user;
  const data: Space = JSON.parse(
    String(sql("SELECT data FROM spaces WHERE id=?").get(space)?.data),
  );
  const members = sql("SELECT name,email FROM users WHERE space=?").all(space);
  switch (action) {
    case "state":
      return res.json({
        ...data,
        name,
        email,
        owner: space === home,
        members: members.map((m) => m.name + " · " + m.email),
        recipes: data.recipes.map((r) => ({
          ...r,
          fans: r.fans.filter((f) => members.some((m) => m.email === f)),
        })),
      });
    case "family":
      if (space !== home || data.family) return fail("Famille déjà active");
      data.family = label.parse(body.title);
      break;
    case "invite": {
      if (!data.family) return fail("Créez une famille");
      const target = emailSchema.parse(body.email);
      if (members.some((m) => m.email === target)) return fail("Déjà membre");
      const code = token();
      sql("DELETE FROM invites WHERE expires<? OR (space=? AND email=?)").run(
        Date.now(),
        space,
        target,
      );
      sql("INSERT INTO invites VALUES(?,?,?,?)").run(
        code,
        target,
        space,
        Date.now() + week,
      );
      return res.json({ code });
    }
    case "join": {
      const invite = sql(
        "SELECT space FROM invites WHERE email=? AND token=? AND expires>?",
      ).get(email, label.parse(body.code), Date.now());
      if (!invite || space !== home || data.family)
        return fail("Invitation invalide, expirée ou famille déjà active");
      sql("UPDATE users SET space=? WHERE email=?").run(invite.space, email);
      sql("DELETE FROM invites WHERE email=?").run(email);
      return res.json({});
    }
    case "leave":
      if (space === home) return fail("Le créateur reste dans sa famille");
      for (const r of data.recipes) r.fans = r.fans.filter((f) => f !== email);
      sql("UPDATE users SET space=home WHERE email=?").run(email);
      break;
    case "import":
      try {
        return res.json(await importRecipe(body.url));
      } catch {
        return fail(
          "Import impossible. Vérifiez le lien HTTPS ou saisissez la recette manuellement.",
        );
      }
    case "save": {
      const value = recipe.parse(body.recipe);
      if (body.id) {
        const r = data.recipes.find((r) => r.id === body.id);
        if (!r) return fail("Recette introuvable");
        Object.assign(r, value);
        for (const b of data.baskets)
          if (b.meals.some((m) => m.recipeId === r.id)) b.checked = [];
      } else data.recipes.unshift({ ...value, id: id(), fans: [] });
      break;
    }
    case "deleteRecipe": {
      const index = data.recipes.findIndex((r) => r.id === body.id);
      if (index < 0) return fail("Recette introuvable", 404);
      data.recipes.splice(index, 1);
      for (const b of data.baskets) {
        if (!b.meals.some((m) => m.recipeId === body.id)) continue;
        b.meals = b.meals.filter((m) => m.recipeId !== body.id);
        const remaining = new Set(shopping(b, data.recipes).map((i) => i.key));
        b.checked = b.checked.filter((key) => remaining.has(key));
      }
      break;
    }
    case "favorite": {
      const r = data.recipes.find((r) => r.id === body.id);
      if (!r) return fail("Recette introuvable");
      r.fans = r.fans.includes(String(email))
        ? r.fans.filter((f) => f !== email)
        : [...r.fans, String(email)];
      break;
    }
    case "basket": {
      const value = z
        .object({ title: label, defaultServings: portions.optional() })
        .parse(body);
      data.baskets.unshift({ ...value, id: id(), meals: [], checked: [] });
      break;
    }
    default: {
      if (action === "meal" && !body.basket && !data.baskets.length) {
        data.baskets.push({
          id: id(),
          title: label.parse(body.title),
          meals: [],
          checked: [],
        });
      }
      const b =
        action === "meal" && !body.basket
          ? data.baskets[0]
          : data.baskets.find((b) => b.id === body.basket);
      if (!b) return fail("Panier introuvable");
      if (action === "deleteBasket") {
        data.baskets = data.baskets.filter((item) => item.id !== b.id);
      } else if (action === "check") {
        const key = z.string().max(800).parse(body.key);
        b.checked = b.checked.filter((k) => k !== key);
        if (z.boolean().parse(body.checked)) b.checked.push(key);
      } else if (action === "meal") {
        const m = z
          .object({
            date: z.iso.date().optional(),
            slot: label.optional(),
            count: portions,
            recipeId: label,
          })
          .parse(body);
        if (
          (m.date && b.start && m.date < b.start) ||
          (m.date && b.end && m.date > b.end) ||
          !data.recipes.some((r) => r.id === m.recipeId)
        )
          return fail("Repas invalide");
        const old = b.meals.find((x) => x.id === body.id);
        if (body.id && !old) return fail("Repas supprimé");
        if (
          old?.recipeId !== m.recipeId &&
          b.meals.some((item) => item.recipeId === m.recipeId)
        )
          return fail("Cette recette est déjà dans le panier.", 409);
        if (old) Object.assign(old, m);
        else b.meals.push({ ...m, id: id() });
        b.meals.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
        b.checked = [];
      } else if (action === "remove") {
        b.meals = b.meals.filter((m) => m.id !== body.id);
        b.checked = [];
      } else return fail("Action inconnue");
    }
  }
  sql("UPDATE spaces SET data=? WHERE id=?").run(JSON.stringify(data), space);
  res.json({});
});
const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
  res
    .status(err instanceof z.ZodError ? 400 : 500)
    .json({ message: "Vérifiez les champs et les quantités." });
};
app.use("/api", errors);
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
