import { defineMutationHandler } from "../../../http/authenticated.ts";
import { writes } from "../../../../shared/api.ts";
import { inviteFamilyMember } from "../../../domains/families/family.service.ts";

export default defineMutationHandler(writes.invite, ({ db, actor }) =>
  inviteFamilyMember(db, actor),
);
