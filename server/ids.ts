import { createHash } from "node:crypto";
export { v7 } from "uuid";
export const digest = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
