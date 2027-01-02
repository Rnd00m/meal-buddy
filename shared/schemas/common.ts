import { z } from "zod";
export const id = z.uuidv7();
export const ids = z.array(id).max(500);
