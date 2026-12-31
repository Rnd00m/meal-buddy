import { defineApi, readJson } from "../../../http/api.ts";
import { id } from "../../../../shared/api.ts";
import { transaction } from "../../../database/client.ts";
import { preview } from "../../../domains/families/invitations.ts";

export default defineApi(async (event) => {
  const token = id.parse((await readJson(event)).token);
  return transaction(false, (db) => preview(db, token));
});
