import { getRouterParam } from "h3";
import { id } from "../../../../../../shared/api.ts";
import { roleInput } from "../../../../../../shared/schemas/authorization.schema.ts";
import { defineWriteHandler } from "../../../../../http/authenticated.ts";
import { changeRole } from "../../../../../domains/authorization/authorization.service.ts";
export default defineWriteHandler(
  ({ db, actor, body, event }) =>
    changeRole(
      db,
      actor,
      id.parse(getRouterParam(event, "id")),
      roleInput.parse(body).role,
    ),
  { requireSpace: false },
);
