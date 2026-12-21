begin;
-- Tags use the existing incremental sync stream, including deletion markers.
alter table meal_buddy.items drop constraint items_kind_check,
  add constraint items_kind_check check (kind in ('recipes','baskets','tags'));
create unique index tag_name_per_space on meal_buddy.items(space,lower(body->>'name'))
  where kind='tags' and body is not null;

alter function meal_buddy.clean_recipe(jsonb,uuid) rename to clean_recipe_fields;
create function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  doc jsonb := meal_buddy.clean_recipe_fields(r,scope);
  ids jsonb := r->'tagIds';
begin
  if ids is null then return doc; end if;
  if jsonb_typeof(ids)<>'array' then raise exception 'Tags invalides'; end if;
  -- Counting the matching rows rejects duplicate, deleted and foreign IDs.
  if jsonb_array_length(ids) > 50 or jsonb_array_length(ids) <> (
    select count(*) from meal_buddy.items
    where space=scope and kind='tags' and body is not null and ids ? id::text
  ) then raise exception 'Tags invalides ou supprimés. Vérifiez la sélection.'; end if;
  return doc || jsonb_build_object('tagIds',ids);
end $$;
revoke execute on function meal_buddy.clean_recipe(jsonb,uuid) from public,anon,authenticated;

-- A client without tag support may edit a recipe without erasing its tags.
create function meal_buddy.preserve_tags() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := jsonb_set(new.body,'{tagIds}',old.body->'tagIds');
  return new;
end $$;
revoke execute on function meal_buddy.preserve_tags() from public,anon,authenticated;
create trigger preserve_tags before update of body on meal_buddy.items
  for each row when (old.kind='recipes' and old.body ? 'tagIds'
    and new.body is not null and not (new.body ? 'tagIds'))
  execute function meal_buddy.preserve_tags();

create function meal_buddy.change_tag(act text,args jsonb,expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  rev bigint;
  tid uuid := (args->>'id')::uuid;
  label text := trim(regexp_replace(args->>'name','[[:space:]]+',' ','g'));
  color text := args->>'color';
  doc jsonb;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  select revision+1 into rev from meal_buddy.spaces where id=scope for update;
  if tid is not null and not exists (
    select from meal_buddy.items where id=tid and space=scope and kind='tags' and body is not null
  ) then raise exception 'Tag introuvable'; end if;
  if act='saveTag' then
    if jsonb_typeof(args->'name') is distinct from 'string' or length(label) not between 1 and 32
      or color is null or color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Nom ou couleur du tag invalide'; end if;
    if exists (select from meal_buddy.items where space=scope and kind='tags'
        and lower(body->>'name')=lower(label) and id is distinct from tid)
      then raise exception 'Ce tag existe déjà.'; end if;
    doc := jsonb_build_object('name',label,'color',color);
  elsif act='deleteTag' and tid is not null then
    update meal_buddy.items set body=jsonb_set(body,'{tagIds}',(body->'tagIds') - tid::text), revision=rev
      where space=scope and kind='recipes' and (body->'tagIds') ? tid::text;
  else raise exception 'Action inconnue'; end if;
  if tid is null then
    insert into meal_buddy.items(space,kind,body,revision) values(scope,'tags',doc,rev) returning id into tid;
  else
    update meal_buddy.items set body=doc,revision=rev where id=tid;
  end if;
  update meal_buddy.spaces set revision=rev where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('id',tid,'stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
revoke execute on function meal_buddy.change_tag(text,jsonb,uuid) from public,anon;
grant execute on function meal_buddy.change_tag(text,jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case
    when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    when act in ('saveTag','deleteTag') then meal_buddy.change_tag(act,args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
