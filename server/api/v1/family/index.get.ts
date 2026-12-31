import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { activeMembers } from "../../../domains/sync/actor.ts";

export default defineAuthenticatedHandler(async ({ db, actor }) => ({
  family: actor.family,
  owner: actor.owner,
  members: (await activeMembers(db, actor.space)).map((m) => m.label),
}));
