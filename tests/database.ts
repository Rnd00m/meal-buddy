import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { State } from "../shared/model.ts";
import type { Snapshot, ChangeResult } from "../shared/api.ts";
import { materialize } from "../server/cookbook.ts";

// Model Supabase's auth.uid() and Storage metadata in a disposable Postgres.
export async function database({ grantInvites = true } = {}) {
  const db = new PGlite();
  await db.exec(`
 create role anon;
 create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create schema storage;
 create table storage.objects(bucket_id text,name text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated;
 grant select,insert,delete on storage.objects to authenticated;
 create publication supabase_realtime;
 `);
  const admin = randomUUID();
  for (const f of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (f.endsWith("_invitation_only_signup.sql"))
      await db.query(
        "insert into auth.users values ($1,'admin@example.org','{}',now())",
        [admin],
      );
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  }
  async function setInvites(email: string, grant: boolean) {
    const file = grant ? "grant_invite_users" : "revoke_invite_users";
    const sql = await readFile("supabase/queries/" + file + ".sql", "utf8");
    return db.query(sql.replace("'account@example.com'", "$1"), [email]);
  }
  if (grantInvites) await setInvites("admin@example.org", true);
  async function createUser(
    email: string,
    metadata: Record<string, string>,
    confirmed = false,
  ) {
    const id = randomUUID();
    await db.query(
      "insert into auth.users values ($1,$2,$3,case when $4 then now() end)",
      [id, email, JSON.stringify(metadata), confirmed],
    );
    return id;
  }
  async function register(email: string, name: string, token?: string) {
    const signup_invitation =
      token ?? (await rpc(admin, "meal_issue_signup", {}));
    return createUser(email, { name, signup_invitation }, true);
  }
  type Params = Record<string, unknown>;
  function rpc(uid: string, fn: "meal_sync", p: Params): Promise<Snapshot>;
  function rpc(
    uid: string,
    fn: "meal_change",
    p: Params,
  ): Promise<ChangeResult>;
  function rpc(
    uid: string,
    fn: "meal_issue_signup",
    p: Params,
  ): Promise<string>;
  function rpc(
    uid: string,
    fn: "meal_family_preview",
    p: Params,
  ): Promise<{ name: string; canSignup: boolean } | null>;
  async function rpc(uid: string, fn: string, p: Params) {
    return db.transaction(async (tx) => {
      await tx.exec(
        uid ? "set local role authenticated" : "set local role anon",
      );
      if (fn === "meal_family_preview")
        return (
          await tx.query<{ name: { name: string; canSignup: boolean } | null }>(
            "select public.meal_family_preview($1) as name",
            [p.token],
          )
        ).rows[0].name;
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        uid,
      ]);
      if (fn === "meal_issue_signup") {
        const result = await tx.query<{ token: string }>(
          "select public.meal_issue_signup() as token",
        );
        return result.rows[0].token;
      }
      const result =
        fn === "meal_sync"
          ? await tx.query<{ value: Snapshot }>(
              "select public.meal_sync($1,$2) as value",
              [p.known_space ?? null, p.since ?? 0],
            )
          : await tx.query<{ value: ChangeResult }>(
              "select public.meal_change($1,$2,$3) as value",
              [p.act, JSON.stringify(p.args), p.expected],
            );
      return result.rows[0].value;
    });
  }
  function client(uid: string) {
    let space = uid;
    async function sync(since = 0) {
      return rpc(uid, "meal_sync", { known_space: space, since });
    }
    async function read(): Promise<State> {
      const data = await rpc(uid, "meal_sync", {});
      space = data.space;
      return materialize(data);
    }
    function write(
      act: "invite",
      args?: unknown,
    ): Promise<ChangeResult & { code: string }>;
    function write(act: string, args?: unknown): Promise<ChangeResult>;
    async function write(act: string, args: unknown = {}) {
      return rpc(uid, "meal_change", { act, args, expected: space });
    }
    return { read, write, sync };
  }
  return { db, client, register, createUser, rpc, admin, setInvites };
}
