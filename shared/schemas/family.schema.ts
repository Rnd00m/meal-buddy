import { z } from "zod";
import { label } from "../model.ts";
import { id } from "./common.ts";
export const createFamilySchema = z.object({ title: label });
export const deleteFamilySchema = z.object({});
export const leaveFamilySchema = z.object({});
export const removeFamilyMemberSchema = z.object({
  member: z.uuidv7().or(z.string().regex(/^\d+$/)),
});
export const inviteFamilyMemberSchema = z.object({});
export const joinFamilySchema = z.object({ code: id });
