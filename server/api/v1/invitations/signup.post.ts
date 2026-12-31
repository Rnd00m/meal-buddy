import { defineWriteHandler } from "../../../http/authenticated.ts";
import { issueSignupInvitation } from "../../../domains/families/invitations.ts";

export default defineWriteHandler(
  ({ db, actor }) => issueSignupInvitation(db, actor),
  {
    requireSpace: false,
  },
);
