import { ingredientKey } from "../../shared/ingredients.ts";
import { Router, type Request } from "express";
import { z } from "zod";
import {
  SPACE_HEADER,
  writes,
  id,
  type Snapshot,
  type ChangeResult,
  type Operation,
} from "../../shared/api.ts";
import { shopping, type State } from "../../shared/model.ts";
import { findIngredients, ingredientCatalog } from "../../shared/catalog.ts";

export interface Cookbook {
  sync(space: string | null, since: number): Promise<Snapshot>;
  change(
    action: string,
    args: Record<string, unknown>,
    expected: string,
  ): Promise<ChangeResult>;
  preview(token: string): Promise<unknown>;
  signup(): Promise<string>;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
function missing(): never {
  throw new ApiError(404, "NOT_FOUND", "Ressource introuvable.");
}
function visible(data: Snapshot) {
  for (const row of data.changes) {
    if (row.kind === "recipes" && row.body) {
      row.body.isFavorite =
        row.body.fans?.includes(data.email) ?? row.body.isFavorite ?? false;
      delete row.body.fans;
    }
  }
  return data;
}
export function materialize(data: Snapshot): State {
  const state: State = { ...data, recipes: [], tags: [], baskets: [] };
  for (const row of data.changes) {
    if (!row.body) continue;
    switch (row.kind) {
      case "recipes":
        state.recipes.unshift({ ...row.body, id: row.id });
        break;
      case "tags":
        state.tags.unshift({ ...row.body, id: row.id });
        break;
      case "baskets":
        state.baskets.unshift({ ...row.body, id: row.id });
        break;
    }
  }
  return state;
}
export function cookbookRouter(
  connect: (req: Request, guest: boolean) => Promise<Cookbook>,
) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/health", (_, res) => {
    res.json({ ok: true });
  });
  router.post("/invitations/preview", async (req, res) => {
    const token = id.parse(req.body?.token);
    res.json(await (await connect(req, true)).preview(token));
  });
  router.post("/invitations/signup", async (req, res) => {
    res.json(await (await connect(req, false)).signup());
  });
  router.get("/sync", async (req, res) => {
    const { space, since } = z
      .object({
        space: id.optional(),
        since: z.coerce.number().int().nonnegative().default(0),
      })
      .parse(req.query);
    res.json(
      visible(await (await connect(req, false)).sync(space ?? null, since)),
    );
  });
  for (const operation of Object.keys(writes) as Operation[]) {
    const { method, path, action, schema } = writes[operation];
    router.all(path, async (req, res, next) => {
      if (req.method !== method) return next();
      const expected = id.parse(req.get(SPACE_HEADER));
      const args: Record<string, unknown> = schema.parse({
        ...req.body,
        ...req.params,
      });
      if (operation === "addItem" || operation === "removeItem")
        args.add = operation === "addItem";
      const saveGallery =
        action === "save" &&
        (args.recipe as State["recipes"][number]).extraImages?.length;
      const result = await (
        await connect(req, false)
      ).change(saveGallery ? "saveGallery" : action, args, expected);
      res.json(result);
    });
  }
  const reads = [
    "/recipes",
    "/recipes/:id",
    "/tags",
    "/baskets",
    "/baskets/:id",
    "/baskets/:id/shopping-list",
    "/shopping/suggestions",
    "/ingredients",
    "/ingredients/:ingredient/recipes",
    "/family",
    "/me",
  ];
  router.get(reads, async (req, res) => {
    const data = visible(await (await connect(req, false)).sync(null, 0));
    const state = materialize(data);
    const { id: target, ingredient } = req.params;
    const query = z.string().max(200).default("").parse(req.query.q);
    const [resource] = req.path.slice(1).split("/");
    switch (resource) {
      case "recipes":
        res.json(
          target
            ? (state.recipes.find((r) => r.id === target) ?? missing())
            : state.recipes,
        );
        break;
      case "ingredients": {
        const catalog = ingredientCatalog(
          state.recipes,
          state.ingredientHistory,
        );
        if (!ingredient) {
          res.json(findIngredients(catalog, query));
          break;
        }
        const ids = new Set(
          catalog.find((i) => i.key === ingredientKey(String(ingredient)))
            ?.recipeIds ?? missing(),
        );
        res.json(state.recipes.filter((r) => ids.has(r.id)));
        break;
      }
      case "baskets": {
        if (!target) {
          res.json(state.baskets);
          break;
        }
        const basket = state.baskets.find((b) => b.id === target) ?? missing();
        res.json(
          req.path.endsWith("/shopping-list")
            ? shopping(basket, state.recipes)
            : basket,
        );
        break;
      }
      case "tags":
        res.json(state.tags);
        break;
      case "shopping":
        res.json(state.shoppingHistory ?? []);
        break;
      case "family":
        res.json({
          family: state.family,
          members: state.members,
          owner: state.owner,
        });
        break;
      case "me":
        res.json({ name: state.name, email: state.email, space: data.space });
        break;
    }
  });
  return router;
}
