import { defineApi } from "../../../http/api.ts";
import { transaction } from "../../../database/client.ts";
import { identity } from "../../../adapters/auth.ts";
import { confirmSession } from "../../../domains/accounts/account.service.ts";

export default defineApi(async (event) => {
  const verified = await identity(event);
  return transaction(true, async (db) => {
    await confirmSession(db, verified);
    return { ok: true };
  });
});
