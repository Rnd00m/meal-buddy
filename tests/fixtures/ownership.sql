-- Test fixture only. Supplied V1 ownership variant.
begin;

-- Keep the existing space ID and private object paths, even after succession.
-- Membership grants access. Only family administration needs a single manager.
alter table meal_buddy.spaces drop constraint spaces_id_fkey,
  add column manager_id uuid;
alter table meal_buddy.profiles
  add column personal_space uuid references meal_buddy.spaces(id),
  add column email text,
  add column email_verified boolean not null default false;
update meal_buddy.spaces set manager_id=id;
update meal_buddy.profiles p set personal_space=p.id, email=u.email,
  email_verified=u.email_confirmed_at is not null from auth.users u where u.id=p.id;
alter table meal_buddy.spaces alter column manager_id set not null,
  add foreign key(manager_id) references meal_buddy.profiles(id) deferrable initially deferred;
alter table meal_buddy.profiles alter column personal_space set not null,
  alter column email set not null;

-- Supabase compatibility adapters. Application reads use the local profile.
create or replace function meal_buddy.signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into meal_buddy.spaces(id,manager_id) values(new.id,new.id);
  insert into meal_buddy.profiles(id,name,space,personal_space,email,email_verified)
    values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),200),''),'Chef'),
           new.id,new.id,new.email,new.email_confirmed_at is not null);
  insert into public.meal_signals(user_id) values(new.id);
  return new;
end $$;
create function meal_buddy.refresh_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update meal_buddy.profiles set email=new.email, email_verified=new.email_confirmed_at is not null
    where id=new.id;
  return new;
end $$;
create trigger meal_contact after update of email,email_confirmed_at on auth.users
  for each row execute function meal_buddy.refresh_contact();

-- Updating every member profile while holding the book lock can deadlock
-- concurrent editors. Keep notifications on separate rows.
create table meal_buddy.signals (
  user_id uuid primary key references meal_buddy.profiles(id) on delete cascade,
  stamp uuid not null default gen_random_uuid()
);
revoke all on meal_buddy.signals from public,anon,authenticated;
insert into meal_buddy.signals(user_id,stamp)
  select p.id,coalesce(s.stamp,gen_random_uuid()) from meal_buddy.profiles p
  left join public.meal_signals s on s.user_id=p.id;

-- Legacy RPC calls signal through Realtime. Drizzle can publish locally even
-- without a Realtime adapter. Distinct checks stop the two bridges recursing.
create function meal_buddy.mirror_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_schema='public' then
    insert into meal_buddy.signals(user_id,stamp) values(new.user_id,new.stamp)
      on conflict (user_id) do update set stamp=excluded.stamp where meal_buddy.signals.stamp<>excluded.stamp;
  else
    update public.meal_signals set stamp=new.stamp where user_id=new.user_id and stamp<>new.stamp;
  end if;
  return new;
end $$;
create trigger meal_signal_in after insert or update of stamp on public.meal_signals
  for each row execute function meal_buddy.mirror_stamp();
create trigger meal_signal_out after update of stamp on meal_buddy.signals
  for each row execute function meal_buddy.mirror_stamp();


-- Never guess which account an email once pointed to. Abort the entire
-- migration if any match is missing, ambiguous or outside the original book.
create table meal_buddy.favorites (
  user_id uuid not null references meal_buddy.profiles(id) on delete cascade,
  recipe_id uuid not null references meal_buddy.items(id) on delete cascade,
  primary key(user_id,recipe_id)
);
create index on meal_buddy.favorites(recipe_id);
revoke all on meal_buddy.favorites from public,anon,authenticated;
do $$
begin
  if exists (
    select from meal_buddy.items i
    cross join lateral jsonb_array_elements_text(i.body->'fans') f(email)
    where i.kind='recipes' and (select count(*) from meal_buddy.profiles p
      where lower(p.email)=lower(f.email) and i.space in (p.space,p.personal_space))<>1
  ) then raise exception 'Favori sans correspondance unique. Corrigez la copie avant la migration.'; end if;
end $$;
insert into meal_buddy.favorites(user_id,recipe_id)
  select distinct p.id,i.id from meal_buddy.items i
  cross join lateral jsonb_array_elements_text(i.body->'fans') f(email)
  join meal_buddy.profiles p on lower(p.email)=lower(f.email) and i.space in (p.space,p.personal_space)
  where i.kind='recipes';
update meal_buddy.items set body=body-'fans' where kind='recipes' and body ? 'fans';

-- Older SQL save paths can still attach an empty fans array. Drop it at the
-- boundary. Recipe deletion is a tombstone, so a foreign key alone is insufficient.
create function meal_buddy.recipe_favorites() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.body is null then
    delete from meal_buddy.favorites where recipe_id=new.id;
  else
    new.body := new.body - 'fans' - 'isFavorite';
  end if;
  return new;
end $$;
create trigger meal_recipe_favorites before insert or update of body on meal_buddy.items
  for each row when (new.kind='recipes') execute function meal_buddy.recipe_favorites();

-- A database rehearsing the Drizzle migration also contains a secondary
-- recipe index. Only purge the corresponding projected root. Its foreign
-- keys remove dependent rows without touching another family's cookbook.
create function meal_buddy.prune_projection() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='spaces' and to_regclass('cookbook.spaces') is not null then
    delete from cookbook.spaces where id=old.id;
  elsif tg_table_name='profiles' and to_regclass('cookbook.users') is not null then
    delete from cookbook.users where id=old.id;
  end if;
  return old;
end $$;
revoke all on function meal_buddy.prune_projection() from public,anon,authenticated;
create trigger meal_prune_space after delete on meal_buddy.spaces
  for each row execute function meal_buddy.prune_projection();
create trigger meal_prune_user after delete on meal_buddy.profiles
  for each row execute function meal_buddy.prune_projection();

-- Delete a private book with its sole user. A family retains its identity,
-- recipes, baskets and photos. The earliest registered remaining member takes over.
create function meal_buddy.on_profile_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  active meal_buddy.spaces%rowtype;
  successor uuid;
begin
  select * into strict active from meal_buddy.spaces where id=old.space for update;
  if active.family='' then
    delete from meal_buddy.spaces where id=old.space and manager_id=old.id;
    return old;
  end if;
  if old.personal_space<>old.space then
    if exists(select from meal_buddy.items where space=old.personal_space and body is not null)
      or exists(select from meal_buddy.spaces where id=old.personal_space and cardinality(shopping_history)>0) then
      raise exception 'Carnet personnel non vide. Décidez du sort des données privées avant suppression.';
    end if;
    delete from meal_buddy.spaces where id=old.personal_space and manager_id=old.id;
  end if;
  if active.manager_id=old.id then
    select id into successor from meal_buddy.profiles where space=old.space
      order by profile_no limit 1 for update;
    if successor is null then
      raise exception 'Dernier membre. Dissolvez explicitement la famille avant de supprimer ce compte.';
    end if;
    update meal_buddy.spaces set manager_id=successor where id=old.space;
  end if;
  update meal_buddy.signals set stamp=gen_random_uuid() where user_id in
    (select id from meal_buddy.profiles where space=old.space);
  return old;
end $$;
create trigger meal_profile_deleted after delete on meal_buddy.profiles
  for each row execute function meal_buddy.on_profile_deleted();

create or replace function meal_buddy.read_changes(known_space uuid, since bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'space', s.id, 'revision', s.revision, 'stamp',(select stamp from meal_buddy.signals where user_id=p.id),'owner',p.id=s.manager_id,
    'family',s.family,'email',p.email,'name',p.name,
    'members',(select jsonb_agg(m.name || ' · ' || m.email order by m.name)
      from meal_buddy.profiles m where m.space=s.id),
    'memberKeys',case when p.id=s.manager_id and s.family<>'' then
      (select jsonb_object_agg(m.name || ' · ' || m.email,m.id::text)
       from meal_buddy.profiles m where m.space=s.id and m.id<>p.id) end,
    'changes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'kind',i.kind,'created',i.created,'body',
      case when i.kind='recipes' and i.body is not null then
        i.body || jsonb_build_object('isFavorite',f.user_id is not null) else i.body end)
      order by i.created)
      from meal_buddy.items i left join meal_buddy.favorites f on f.recipe_id=i.id and f.user_id=p.id
      where i.space=s.id and
        case when known_space=s.id then i.revision>since else i.body is not null end),'[]')
  ) from meal_buddy.profiles p join meal_buddy.spaces s on s.id=p.space where p.id=auth.uid()
$$;
create or replace function meal_buddy.join_family(member_id uuid, token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  mail text;
begin
  select lower(u.email) into mail from meal_buddy.profiles p
    join auth.users u on u.id=p.id join meal_buddy.spaces s on s.id=p.space
    where p.id=member_id and p.space=p.personal_space and s.family='' and u.email_confirmed_at is not null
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

-- The compatibility RPC and the Drizzle path share the same favorites.
create or replace function meal_buddy.write_change(act text,args jsonb,expected uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  member meal_buddy.profiles%rowtype;
  book meal_buddy.spaces%rowtype;
  target meal_buddy.profiles%rowtype;
  rid uuid;
  title text := trim(args->>'title');
  affected uuid[];
begin
  if act is null or act not in ('favorite','family','deleteFamily','leave','removeMember') then
    return meal_buddy.write_family_change(act,args,expected);
  end if;
  select * into member from meal_buddy.profiles where id=uid for update;
  if not found or member.space is distinct from expected then
    raise exception 'Espace modifié. Actualisez la page.';
  end if;
  select * into strict book from meal_buddy.spaces where id=expected for update;
  if act='favorite' then
    rid := (args->>'id')::uuid;
    update meal_buddy.items set revision=book.revision+1
      where space=expected and id=rid and kind='recipes' and body is not null;
    if not found then raise exception 'Recette introuvable'; end if;
    delete from meal_buddy.favorites where recipe_id=rid and user_id=uid;
    if not found then insert into meal_buddy.favorites(user_id,recipe_id) values(uid,rid); end if;
    affected := array[uid];
  elsif act='family' then
    if book.manager_id<>uid or book.family<>'' then raise exception 'Famille déjà active'; end if;
    if title is null or length(title) not between 1 and 200 then raise exception 'Nom invalide'; end if;
    update meal_buddy.spaces set family=title where id=expected;
    affected := array[uid];
  else
    if book.family='' then raise exception 'Aucune famille active'; end if;
    if act='leave' and uid=book.manager_id then raise exception 'Le responsable reste dans sa famille'; end if;
    if act<>'leave' and uid<>book.manager_id then raise exception 'Accès refusé'; end if;
    perform 1 from meal_buddy.profiles where space=expected for update;
    select array_agg(id) into affected from meal_buddy.profiles where space=expected;
    if act='deleteFamily' then
      if member.personal_space<>expected then
        if exists(select from meal_buddy.items where space=member.personal_space and body is not null)
          or exists(select from meal_buddy.spaces where id=member.personal_space and cardinality(shopping_history)>0)
          then raise exception 'Deux carnets non vides. Conservez les données privées avant de dissoudre la famille.';
        end if;
        update meal_buddy.profiles set personal_space=expected where id=uid;
        delete from meal_buddy.spaces where id=member.personal_space and manager_id=uid;
      end if;
      delete from meal_buddy.invites where space=expected;
      update meal_buddy.spaces set family='' where id=expected;
      update meal_buddy.profiles set space=personal_space where space=expected and id<>uid;
      delete from meal_buddy.favorites f using meal_buddy.items i
        where i.id=f.recipe_id and i.space=expected and f.user_id<>uid;
    else
      select * into target from meal_buddy.profiles where space=expected and id<>book.manager_id
        and case when act='leave' then id=uid else id::text=args->>'member' end;
      if not found then raise exception 'Membre introuvable'; end if;
      delete from meal_buddy.invites where space=expected and issuer_no=target.profile_no;
      update meal_buddy.profiles set space=personal_space where id=target.id;
      delete from meal_buddy.favorites f using meal_buddy.items i
        where i.id=f.recipe_id and i.space=expected and f.user_id=target.id;
    end if;
  end if;
  update meal_buddy.spaces set revision=revision+1 where id=expected;
  update meal_buddy.signals set stamp=gen_random_uuid() where user_id=any(affected);
  return jsonb_build_object('stamp',(select stamp from meal_buddy.signals where user_id=uid));
end $$;
revoke execute on function meal_buddy.refresh_contact(), meal_buddy.mirror_stamp(),
  meal_buddy.recipe_favorites(),meal_buddy.on_profile_deleted() from public,anon,authenticated;
-- Return only the context for the caller. A path is never proof of access.
-- Supabase Storage policies still enforce membership and references at write time.
create function public.meal_photo_context(deleting text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('space',p.space,'inUse',
    case when cardinality(deleting)>0 then exists(
      select from meal_buddy.items i where i.space=p.space and i.kind='recipes'
        and (i.body->>'image'=any(deleting) or (i.body->'extraImages') ?| deleting)
    ) else false end)
    from meal_buddy.profiles p where p.id=auth.uid()
$$;
revoke all on function public.meal_photo_context(text[]) from public,anon;
grant execute on function public.meal_photo_context(text[]) to authenticated;

commit;
