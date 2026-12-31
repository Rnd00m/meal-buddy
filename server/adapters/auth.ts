import { serverSupabaseClient } from "#supabase/server";
import { getHeader, type H3Event } from "h3";
import { ensure } from "../errors.ts";
export interface Identity {
  subject: string;
  email: string;
}
export async function identity(event: H3Event): Promise<Identity> {
  const token = getHeader(event, "authorization")?.match(/^Bearer (.+)$/i)?.[1];
  ensure(token, "Connexion requise.", 401);
  const client = await serverSupabaseClient(event);
  const { data, error } = await client.auth.getUser(token);
  ensure(
    !error && data.user?.email_confirmed_at && data.user.email,
    "Session expirée ou adresse non confirmée.",
    401,
  );
  return { subject: data.user.id, email: data.user.email };
}
