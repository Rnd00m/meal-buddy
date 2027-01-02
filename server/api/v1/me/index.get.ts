import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";

export default defineAuthenticatedHandler(({ actor }) => ({
  accountId: actor.person,
  role: actor.role,
  permissions: actor.permissions,
  canInvite: actor.canInvite,
  cookbookRole: actor.cookbookRole,
  cookbookType: actor.cookbookType,
  name: actor.name,
  email: actor.email,
  space: actor.space,
}));
