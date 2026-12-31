import { defineApi } from "../../../http/api.ts";
import { transaction } from "../../../database/client.ts";
import { identity } from "../../../adapters/auth.ts";
import { confirmReservation } from "../../../domains/families/invitations.ts";

export default defineApi(async (event) => {
  const { subject } = await identity(event);
  return transaction(true, async (db) => {
    await confirmReservation(db, subject);
    return { ok: true };
  });
});
