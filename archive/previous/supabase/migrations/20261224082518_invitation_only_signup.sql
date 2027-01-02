begin;

-- Keep Auth identifiers out of permission records. A profile keeps its
-- internal key when changing households or updating its email.
alter table meal_buddy.profiles
  add column profile_no bigint generated always as identity unique;

create table meal_buddy.user_permissions (
  profile_no bigint not null references meal_buddy.profiles(profile_no) on delete cascade,
  permission text not null check (permission <> ''),
  primary key (profile_no, permission)
);
create table meal_buddy.signup_invitations (
  token_hash bytea primary key,
  expires_at timestamptz not null default now() + interval '7 days'
);
revoke all on meal_buddy.user_permissions, meal_buddy.signup_invitations
  from public, anon, authenticated;

create function meal_buddy.can_issue_signup() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from meal_buddy.user_permissions g
    join meal_buddy.profiles p using (profile_no)
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and u.email_confirmed_at is not null
      and g.permission = 'invite_users'
  )
$$;

create function meal_buddy.issue_signup() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  token uuid := gen_random_uuid();
begin
  if not meal_buddy.can_issue_signup() then
    raise exception 'Accès refusé';
  end if;
  delete from meal_buddy.signup_invitations where expires_at <= now();
  insert into meal_buddy.signup_invitations(token_hash)
    values (sha256(convert_to(token::text,'UTF8')));
  return token;
end $$;

create function public.meal_issue_signup() returns uuid
language sql security invoker set search_path = '' as $$
  select meal_buddy.issue_signup()
$$;

create or replace function public.meal_sync(known_space uuid, since bigint) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select meal_buddy.read_changes(known_space,since)
    || jsonb_build_object('canInvite',meal_buddy.can_issue_signup())
$$;

-- An atomic DELETE in the Auth transaction protects concurrent sign-ups and
-- restores the invitation if account creation rolls back.
create function meal_buddy.require_signup_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  token text := new.raw_user_meta_data->>'signup_invitation';
begin
  if nullif(btrim(new.email),'') is null or token is null or length(token) <> 36 then
    raise exception 'Invitation requise';
  end if;
  delete from meal_buddy.signup_invitations
    where token_hash = sha256(convert_to(token,'UTF8')) and expires_at > clock_timestamp();
  if not found then raise exception 'Invitation invalide ou expirée'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'signup_invitation';
  return new;
end $$;

revoke execute on function meal_buddy.require_signup_invitation(),
  meal_buddy.can_issue_signup(), meal_buddy.issue_signup(), public.meal_issue_signup()
  from public, anon, authenticated;
grant execute on function meal_buddy.can_issue_signup(), meal_buddy.issue_signup(),
  public.meal_issue_signup() to authenticated;

create trigger meal_require_signup_invitation before insert on auth.users
  for each row execute function meal_buddy.require_signup_invitation();

-- Reuse the private per-user signal so open clients refresh their controls.
-- Permission changes are only made by the database operator.
create function meal_buddy.signal_permission_change() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.meal_signals set stamp = gen_random_uuid()
  where user_id in (
    select id from meal_buddy.profiles
    where profile_no in (old.profile_no, new.profile_no)
  );
  return null;
end $$;
revoke execute on function meal_buddy.signal_permission_change() from public, anon, authenticated;
create trigger meal_permission_change after insert or update or delete
  on meal_buddy.user_permissions for each row
  execute function meal_buddy.signal_permission_change();

commit;
