import type { RecipeTag } from "../../../shared/model.ts";
import type { Db } from "../../database/client.ts";
import { v7 } from "../../ids.ts";
import { ensure } from "../../errors.ts";
import type { Actor } from "../authorization/actor.ts";
import { touch } from "../sync/snapshot.ts";
import * as tagRepository from "./tag.repository.ts";

export async function createTag(
  db: Db,
  actor: Actor,
  input: Pick<RecipeTag, "name" | "color">,
) {
  const id = v7();
  await tagRepository.insertTag(db, actor.space, { ...input, id });
  return { id, stamp: await touch(db, actor.space, "tags", id) };
}

export async function updateTag(db: Db, actor: Actor, tag: RecipeTag) {
  await tagRepository.updateTag(db, actor.space, tag);
  return { id: tag.id, stamp: await touch(db, actor.space, "tags", tag.id) };
}

export async function deleteTag(db: Db, actor: Actor, id: string) {
  const book = actor.space;
  const recipes = await tagRepository.recipesWithTag(db, book, id);
  await tagRepository.deleteTag(db, book, id);
  for (const recipe of recipes) await touch(db, book, "recipes", recipe);
  return { id, stamp: await touch(db, book, "tags", id, true) };
}

export async function reorderTags(db: Db, actor: Actor, ids: string[]) {
  const book = actor.space;
  const tags = await tagRepository.listTags(db, book);
  const positions = new Map(ids.map((id, index) => [id, index + 1]));
  ensure(
    ids.length === tags.length && tags.every((tag) => positions.has(tag.id)),
    "Tags modifiés.",
    409,
  );
  for (const [id, position] of positions) {
    await tagRepository.setPosition(db, book, id, position);
    await touch(db, book, "tags", id);
  }
  return {};
}
