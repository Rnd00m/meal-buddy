import { serverSupabaseClient } from "#supabase/server";
import { getHeader, type H3Event } from "h3";
import { ensure } from "../errors.ts";
import type { VerifiedIdentity } from "../domains/accounts/account.service.ts";
import { z } from "zod";
export async function identity(event: H3Event): Promise<VerifiedIdentity> {
  const token = getHeader(event, "authorization")?.match(/^Bearer (.+)$/i)?.[1];
  ensure(token, "Connexion requise.", 401);
  const client = await serverSupabaseClient(event);
  const { data, error } = await client.auth.getUser(token);
  ensure(
    !error && data.user?.email_confirmed_at && data.user.email,
    "Session expirée ou adresse non confirmée.",
    401,
  );
  const metadata = data.user.user_metadata;
  return {
    subject: data.user.id,
    email: data.user.email,
    name: z.string().trim().min(1).max(200).catch("Chef").parse(metadata?.name),
    signupInvitation: z.uuidv7().safeParse(metadata?.signup_invitation).data,
    familyInvitation: z.uuidv7().safeParse(metadata?.family_invitation).data,
  };
}
