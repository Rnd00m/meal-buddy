begin;

-- Keep previously issued email-bound links valid. New QR codes are bearer
-- invitations and become bound to an account at signup, before confirmation.
alter table meal_buddy.invites
  drop constraint invites_pkey,
  alter column email drop not null,
  add unique (space,email),
  add column reserved_by uuid unique references auth.users(id)
    on delete cascade deferrable initially deferred;

-- The only public information a holder of an unused code can see is the name.
create function public.meal_family_preview(token uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.family from meal_buddy.invites i
    join meal_buddy.spaces s on s.id=i.space
    where i.code=token and i.reserved_by is null and i.expires>now() and s.family<>''
$$;
revoke all on function public.meal_family_preview(uuid) from public;
grant execute on function public.meal_family_preview(uuid) to anon,authenticated;

-- Require exactly one invitation and consume it in the account transaction.
create or replace function meal_buddy.require_signup_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  personal text := new.raw_user_meta_data->>'signup_invitation';
  family_code text := new.raw_user_meta_data->>'family_invitation';
begin
  if nullif(btrim(new.email),'') is null or num_nonnulls(personal,family_code) <> 1
    or length(coalesce(personal,family_code)) <> 36 then
    raise exception 'Invitation requise';
  end if;
  if family_code is not null then
    update meal_buddy.invites set reserved_by=new.id, email=null
      where code=family_code::uuid and reserved_by is null and expires>clock_timestamp()
      and (email is null or email=lower(new.email));
  else
    delete from meal_buddy.signup_invitations
      where token_hash=sha256(convert_to(personal,'UTF8')) and expires_at>clock_timestamp();
  end if;
  if not found then raise exception 'Invitation invalide ou expirée'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'signup_invitation' - 'family_invitation';
  return new;
end $$;

-- Internal only. A null token is allowed exclusively for the account that
-- reserved the invitation during signup, never from mutable account metadata.
create function meal_buddy.join_family(member_id uuid, token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  mail text;
begin
  select lower(u.email) into mail from meal_buddy.profiles p
    join auth.users u on u.id=p.id join meal_buddy.spaces s on s.id=p.space
    where p.id=member_id and p.space=p.id and s.family='' and u.email_confirmed_at is not null
    for update of p;
  if not found then raise exception 'Famille déjà active ou adresse non confirmée'; end if;

  select s.id into target from meal_buddy.invites i join meal_buddy.spaces s on s.id=i.space
    where s.family<>'' and (
      (token is null and i.reserved_by=member_id) or
      (token=i.code and i.reserved_by is null and i.expires>clock_timestamp()
        and (i.email is null or i.email=mail))
    ) for update of s,i;
  if not found then
    if token is null then return; end if;
    raise exception 'Invitation invalide ou expirée';
  end if;
  delete from meal_buddy.invites where code=token or reserved_by=member_id or email=mail;
  update meal_buddy.profiles set space=target where id=member_id;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=target);
end $$;

create function meal_buddy.confirm_family_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select from meal_buddy.invites where reserved_by=new.id) then
    perform meal_buddy.join_family(new.id,null);
  end if;
  return new;
end $$;
-- INSERT triggers run in alphabetical order, after meal_signup creates the profile.
create trigger meal_signup_family after insert or update of email_confirmed_at on auth.users
  for each row when (new.email_confirmed_at is not null)
  execute function meal_buddy.confirm_family_signup();

alter function meal_buddy.write_change(text,jsonb,uuid) rename to write_cookbook_change;
revoke execute on function meal_buddy.write_cookbook_change(text,jsonb,uuid),
  meal_buddy.join_family(uuid,uuid), meal_buddy.confirm_family_signup()
  from public,anon,authenticated;

create function meal_buddy.write_change(act text,args jsonb,expected uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  scope uuid;
  invitation uuid;
  rev bigint;
  former_members uuid[];
  owner_email text;
begin
  if act is null or act not in ('invite','join','deleteFamily') or (act='invite' and args ? 'email') then
    return meal_buddy.write_cookbook_change(act,args,expected);
  end if;
  select space into scope from meal_buddy.profiles where id=uid for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;

  if act='join' then
    if args->>'code' is null then raise exception 'Invitation requise'; end if;
    perform meal_buddy.join_family(uid,(args->>'code')::uuid);
  elsif act='invite' then
    perform 1 from meal_buddy.spaces where id=scope and family<>'' for update;
    if not found then raise exception 'Aucune famille active'; end if;
    delete from meal_buddy.invites where space=scope and reserved_by is null and expires<=now();
    insert into meal_buddy.invites(space) values(scope) returning code into invitation;
    return jsonb_build_object('code',invitation);
  else
    if uid<>scope then raise exception 'Seul le créateur peut supprimer cette famille'; end if;
    -- Serialize with edits and departures before detaching members.
    perform 1 from meal_buddy.profiles where space=scope for update;
    update meal_buddy.spaces set family='',revision=revision+1 where id=scope and family<>''
      returning revision into rev;
    if not found then raise exception 'Aucune famille active'; end if;
    delete from meal_buddy.invites where space=scope;
    select array_agg(id) into former_members from meal_buddy.profiles where space=scope;
    update meal_buddy.profiles set space=id where space=scope and id<>uid;
    -- The shared cookbook belongs to the creator. Remove former members' favorites.
    select email into owner_email from auth.users where id=uid;
    update meal_buddy.items set revision=rev,
      body=jsonb_set(body,'{fans}',case when body->'fans' ? owner_email
        then jsonb_build_array(owner_email) else '[]'::jsonb end)
      where space=scope and kind='recipes' and body is not null and body->'fans'<>'[]'::jsonb;
    update public.meal_signals set stamp=gen_random_uuid() where user_id=any(former_members);
  end if;
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=uid));
end $$;
revoke execute on function meal_buddy.write_change(text,jsonb,uuid) from public,anon;
grant execute on function meal_buddy.write_change(text,jsonb,uuid) to authenticated;

commit;
