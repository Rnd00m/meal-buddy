import { defineMutationHandler } from "../../../../http/authenticated.ts";
import { writes } from "../../../../../shared/api.ts";
import { removeFamilyMember } from "../../../../domains/families/family.service.ts";

export default defineMutationHandler(
  writes.removeMember,
  ({ db, actor, input }) => removeFamilyMember(db, actor, input.member),
);
