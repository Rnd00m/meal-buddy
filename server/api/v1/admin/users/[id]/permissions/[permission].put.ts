import { getRouterParam } from "h3";
import { id } from "../../../../../../../shared/api.ts";
import {
  permissionName,
  permissionInput,
} from "../../../../../../../shared/schemas/authorization.schema.ts";
import { defineWriteHandler } from "../../../../../../http/authenticated.ts";
import { changePermission } from "../../../../../../domains/authorization/authorization.service.ts";
export default defineWriteHandler(
  ({ db, actor, body, event }) =>
    changePermission(
      db,
      actor,
      id.parse(getRouterParam(event, "id")),
      permissionName.parse(getRouterParam(event, "permission")),
      permissionInput.parse(body).enabled,
    ),
  { requireSpace: false },
);
