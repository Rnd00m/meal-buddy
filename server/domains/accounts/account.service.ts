import { sql } from "drizzle-orm";
import type { Db } from "../../database/client.ts";
import { ensure } from "../../errors.ts";
import { acceptSignup } from "../families/invitations.ts";
import {
  createAccount,
  findUser,
  updateEmail,
  type AccountIdentity,
} from "./account.repository.ts";

export type VerifiedIdentity = AccountIdentity & {
  signupInvitation?: string;
  familyInvitation?: string;
};
export async function confirmSession(db: Db, identity: VerifiedIdentity) {
  // Serialize the first two requests when multiple tabs open the confirmation link.
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${identity.subject},0))`,
  );
  const account = await findUser(db, identity.subject);
  if (account) {
    if (account.email !== identity.email)
      await updateEmail(db, account.id, identity.email);
    return account.id;
  }
  const { signupInvitation, familyInvitation } = identity;
  const code = signupInvitation || familyInvitation;
  ensure(
    code && Boolean(signupInvitation) !== Boolean(familyInvitation),
    "Invitation requise.",
  );
  return acceptSignup(db, code, !!familyInvitation, identity, () =>
    createAccount(db, identity),
  );
}
