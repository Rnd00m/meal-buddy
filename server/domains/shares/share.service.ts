import { randomBytes } from "node:crypto";
import type { Db } from "../../database/client.ts";
import { digest } from "../../ids.ts";
import { ensure } from "../../errors.ts";
import type { Storage } from "../../adapters/storage.ts";
import { recipePhotos } from "../../../shared/model.ts";
import type { Actor } from "../sync/actor.ts";
import { requireRecipe } from "../recipes/recipe.repository.ts";
import { createRecipe } from "../recipes/recipe.service.ts";
import { copyPhoto } from "../media/photo.service.ts";
import * as shareRepository from "./share.repository.ts";

export async function createShare(db: Db, actor: Actor, recipe: string) {
  await revokeShare(db, actor, recipe);
  const token = randomBytes(32).toString("base64url");
  await shareRepository.insertShare(
    db,
    actor.space,
    recipe,
    actor.person,
    digest(token),
  );
  return { token };
}

export async function revokeShare(db: Db, actor: Actor, recipe: string) {
  await requireRecipe(db, actor.space, recipe);
  await shareRepository.deleteShare(db, actor.space, recipe);
  return {};
}

export async function sharedRecipe(db: Db, token: string) {
  ensure(/^[\w-]{43}$/.test(token), "Lien invalide.", 404);
  return shareRepository.getSharedRecipe(db, digest(token));
}

export async function importSharedRecipe(
  db: Db,
  actor: Actor,
  token: string,
  files: Storage,
) {
  const book = actor.space;
  const hash = digest(token);
  const sourceBook = await shareRepository.lockShare(db, hash);
  ensure(sourceBook !== book, "Cette recette appartient déjà au carnet.", 409);
  const existing = await shareRepository.findImport(db, book, hash);
  if (existing) return existing;

  const recipe = await sharedRecipe(db, token);
  const paths: string[] = [];
  for (const source of recipePhotos(recipe)) {
    paths.push(await copyPhoto(db, book, source, files));
  }
  const { id } = await createRecipe(db, actor, {
    ...recipe,
    image: paths[0] ?? "",
    extraImages: paths.slice(1),
    tagIds: [],
  });
  await shareRepository.insertImport(db, book, hash, id);
  return { id };
}
