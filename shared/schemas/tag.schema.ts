import { z } from "zod";
import { label } from "../model.ts";
import { id, ids } from "./common.ts";
const tag = {
  name: label.max(32),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
};
export const createTagSchema = z.object(tag);
export const updateTagSchema = z.object({ id, ...tag });
export const deleteTagSchema = z.object({ id });
export const reorderTagsSchema = z.object({ ids });
