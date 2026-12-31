import { defineWriteHandler } from "../../../http/authenticated.ts";
import { removeAccount } from "../../../domains/families/family.service.ts";

export default defineWriteHandler(async ({ db, actor }) => {
  await removeAccount(db, actor);
  return { ok: true };
});
