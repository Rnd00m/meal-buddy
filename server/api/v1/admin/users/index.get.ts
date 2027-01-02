import { defineAuthenticatedHandler } from "../../../../http/authenticated.ts";
import { listUsers } from "../../../../domains/authorization/authorization.service.ts";
export default defineAuthenticatedHandler(({ db, actor }) =>
  listUsers(db, actor),
);
