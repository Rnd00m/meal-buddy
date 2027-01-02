begin;

-- Invitations issued before this migration have no known issuer. They can
-- still be accepted by an existing account, but cannot create accounts.
alter table meal_buddy.invites
  add column issuer_no bigint references meal_buddy.profiles(profile_no) on delete cascade,
  add column allows_signup boolean not null default false;

create function meal_buddy.family_signup_allowed(invitation meal_buddy.invites)
returns boolean language sql stable security definer set search_path = '' as $$
  select invitation.allows_signup and exists (
    select from meal_buddy.profiles p
    join meal_buddy.user_permissions g using (profile_no)
    join auth.users u on u.id=p.id
    where p.profile_no=invitation.issuer_no and p.space=invitation.space
      and g.permission='invite_users' and u.email_confirmed_at is not null
  )
$$;

-- Cover both QR issuance and older clients renewing an email-bound link.
-- The reservation is made atomically by require_signup_invitation().
create function meal_buddy.guard_family_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' or new.code is distinct from old.code then
    select profile_no into strict new.issuer_no from meal_buddy.profiles
      where id=auth.uid() and space=new.space;
    new.allows_signup := meal_buddy.can_issue_signup();
  elsif new.reserved_by is not null and not meal_buddy.family_signup_allowed(old) then
    raise exception 'Cette invitation nécessite un compte existant';
  end if;
  return new;
end $$;
create trigger meal_guard_family_invitation before insert or update of code,reserved_by
  on meal_buddy.invites for each row execute function meal_buddy.guard_family_invitation();

drop function public.meal_family_preview(uuid);
create function public.meal_family_preview(token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',s.family,'canSignup',meal_buddy.family_signup_allowed(i))
  from meal_buddy.invites i join meal_buddy.spaces s on s.id=i.space
  where i.code=token and i.reserved_by is null and i.expires>now() and s.family<>''
$$;
revoke execute on function public.meal_family_preview(uuid),
  meal_buddy.guard_family_invitation(), meal_buddy.family_signup_allowed(meal_buddy.invites)
  from public,anon,authenticated;
grant execute on function public.meal_family_preview(uuid) to anon,authenticated;

-- Use a stable profile number for removal, never a nickname or a parsed label.
-- Only the creator receives the removable members' identifiers.
create or replace function meal_buddy.read_changes(known_space uuid, since bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'space', s.id, 'revision', s.revision, 'stamp', (select stamp from public.meal_signals where user_id=p.id), 'owner', p.id=s.id,
    'family',s.family,'email',u.email,'name',p.name,
    'members',(select jsonb_agg(m.name || ' · ' || a.email order by m.name)
      from meal_buddy.profiles m join auth.users a on a.id=m.id where m.space=s.id),
    'memberKeys',case when p.id=s.id and s.family<>'' then
      (select jsonb_object_agg(m.name || ' · ' || a.email,m.profile_no::text)
       from meal_buddy.profiles m join auth.users a on a.id=m.id
       where m.space=s.id and m.id<>s.id) end,
    'changes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'kind',i.kind,'body',i.body,'created',i.created) order by i.created)
      from meal_buddy.items i where i.space=s.id and
        case when known_space=s.id then i.revision>since else i.body is not null end),'[]')
  ) from meal_buddy.profiles p join auth.users u on u.id=p.id
    join meal_buddy.spaces s on s.id=p.space where p.id=auth.uid()
$$;

-- Voluntary departure and creator removal restore the same private space.
alter function meal_buddy.write_change(text,jsonb,uuid) rename to write_family_change;
revoke execute on function meal_buddy.write_family_change(text,jsonb,uuid)
  from public,anon,authenticated;
create function meal_buddy.write_change(act text,args jsonb,expected uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  scope uuid;
  target meal_buddy.profiles%rowtype;
  mail text;
  rev bigint;
begin
  if act is null or act not in ('leave','removeMember') then
    return meal_buddy.write_family_change(act,args,expected);
  end if;
  select space into scope from meal_buddy.profiles where id=uid for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  if act='removeMember' and uid<>scope then raise exception 'Seul le créateur peut retirer un membre'; end if;
  if act='leave' and uid=scope then raise exception 'Le créateur reste dans sa famille'; end if;

  select * into target from meal_buddy.profiles where space=scope and id<>scope
    and case when act='leave' then id=uid else profile_no::text=args->>'member' end
    for update;
  if not found then raise exception 'Membre introuvable'; end if;
  update meal_buddy.spaces set revision=revision+1 where id=scope and family<>''
    returning revision into rev;
  if not found then raise exception 'Aucune famille active'; end if;
  select email into mail from auth.users where id=target.id;
  update meal_buddy.items set body=jsonb_set(body,'{fans}',(body->'fans') - mail),revision=rev
    where space=scope and kind='recipes' and (body->'fans') ? mail;
  delete from meal_buddy.invites where space=scope and issuer_no=target.profile_no;
  update meal_buddy.profiles set space=id where id=target.id;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id=target.id or user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=uid));
end $$;
revoke execute on function meal_buddy.write_change(text,jsonb,uuid) from public,anon;
grant execute on function meal_buddy.write_change(text,jsonb,uuid) to authenticated;

commit;
