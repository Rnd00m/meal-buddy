import { z } from "zod";
export const id = z.uuid();
export const ids = z.array(id).max(500);
