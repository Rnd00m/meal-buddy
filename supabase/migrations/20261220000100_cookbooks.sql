-- Fresh project only. App tables are outside the Data API schema.
begin;
create schema meal_buddy;
revoke all on schema meal_buddy from public;
grant usage on schema meal_buddy to authenticated;

create table meal_buddy.spaces (
  id uuid primary key references auth.users on delete cascade,
  family text not null default '' check (length(family)<=200),
  revision bigint not null default 0
);
create table meal_buddy.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  space uuid not null references meal_buddy.spaces
);
create index on meal_buddy.profiles(space);
create table meal_buddy.invites (
  space uuid references meal_buddy.spaces on delete cascade,
  email text not null,
  code uuid unique not null default gen_random_uuid(),
  expires timestamptz not null default now() + interval '7 days',
  primary key(space,email)
);

-- A recipe or a basket is one independently versioned record. A null body
-- marks a deletion, so offline clients can catch up without a full reload.
create table meal_buddy.items (
  id uuid primary key default gen_random_uuid(),
  space uuid not null references meal_buddy.spaces on delete cascade,
  kind text not null check (kind in ('recipes','baskets')),
  body jsonb,
  created bigint generated always as identity,
  revision bigint not null,
  check (octet_length(body::text) <= 524288)
);
create index on meal_buddy.items(space,revision);
create unique index photo_reference on meal_buddy.items ((body->>'image'))
  where kind='recipes' and body->>'image' like '%/%.webp' and body->>'image' not like 'https://%';

-- Only a wake-up signal is published, never the cookbook or the invite codes.
create table public.meal_signals (
  user_id uuid primary key references auth.users on delete cascade,
  stamp uuid not null default gen_random_uuid()
);
alter table public.meal_signals enable row level security;
revoke all on public.meal_signals from public, anon, authenticated;
grant select on public.meal_signals to authenticated;
create policy own_signal on public.meal_signals for select to authenticated
  using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.meal_signals;

create function meal_buddy.signup() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  insert into meal_buddy.spaces(id) values(new.id);
  insert into meal_buddy.profiles(id,name,space)
    values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),200),''),'Chef'),new.id);
  insert into public.meal_signals(user_id) values(new.id);
  return new;
end $$;
create trigger meal_signup after insert on auth.users for each row execute function meal_buddy.signup();

create function meal_buddy.active_space() returns uuid language sql stable security definer set search_path = ''
as $$ select space from meal_buddy.profiles where id=auth.uid() $$;

create function meal_buddy.read_changes(known_space uuid, since bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'space', s.id, 'revision', s.revision, 'stamp', (select stamp from public.meal_signals where user_id=p.id), 'owner', p.id=s.id,
    'family',s.family,'email',u.email,'name',p.name,
    'members',(select jsonb_agg(m.name || ' · ' || a.email order by m.name)
      from meal_buddy.profiles m join auth.users a on a.id=m.id where m.space=s.id),
    'changes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'kind',i.kind,'body',i.body,'created',i.created) order by i.created)
      from meal_buddy.items i where i.space=s.id and
        case when known_space=s.id then i.revision>since else i.body is not null end),'[]')
  ) from meal_buddy.profiles p join auth.users u on u.id=p.id
    join meal_buddy.spaces s on s.id=p.space where p.id=auth.uid()
$$;

revoke all on all tables in schema meal_buddy from public,anon,authenticated;
revoke execute on all functions in schema meal_buddy from public,anon,authenticated;
grant execute on function meal_buddy.active_space() to authenticated;
commit;
