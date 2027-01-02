begin;
create or replace function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  doc jsonb := meal_buddy.clean_recipe_fields(r,scope);
  ids jsonb := r->'tagIds';
begin
  -- clean_recipe_fields already requires every extra image to match the cover's mode.
  if doc->>'image' like 'https://%' then raise exception 'Enregistrez les photos dans Supabase.'; end if;
  if ids is null then return doc; end if;
  if jsonb_typeof(ids)<>'array' then raise exception 'Tags invalides'; end if;
  -- Counting the matching rows rejects duplicate, deleted and foreign IDs.
  if jsonb_array_length(ids) > 50 or jsonb_array_length(ids) <> (
    select count(*) from meal_buddy.items
    where space=scope and kind='tags' and body is not null and ids ? id::text
  ) then raise exception 'Tags invalides ou supprimés. Vérifiez la sélection.'; end if;
  return doc || jsonb_build_object('tagIds',ids);
end $$;

-- Only replace a previously saved gallery if its original URLs still match.
-- A full recipe save would reset the shopping checklist for every linked basket.
create function meal_buddy.archive_photos(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  rev bigint;
  rid uuid := (args->>'id')::uuid;
  doc jsonb;
  originals jsonb;
  paths jsonb := args->'paths';
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié.'; end if;
  select revision+1 into rev from meal_buddy.spaces where id=scope for update;
  select body into doc from meal_buddy.items where space=scope and id=rid and kind='recipes' and body is not null;
  originals := jsonb_build_array(doc->>'image') || coalesce(doc->'extraImages','[]'::jsonb);
  if doc is null or doc->>'image' not like 'https://%' or originals is distinct from args->'originals'
    then raise exception 'Galerie modifiée.'; end if;
  if jsonb_typeof(paths) is distinct from 'array' or jsonb_array_length(paths)<>jsonb_array_length(originals)
    or exists(select from jsonb_array_elements_text(paths) p(path)
      where path is null or path !~ ('^'||scope::text||'/[0-9a-f-]{36}[.]webp$')
        or meal_buddy.photo_in_use(path)
        or not exists(select from storage.objects where bucket_id='meal-photos' and name=path))
    or jsonb_array_length(paths)<>(select count(distinct value) from jsonb_array_elements_text(paths))
    then raise exception 'Galerie invalide.'; end if;
  update meal_buddy.items set body=doc || jsonb_build_object('image',paths->>0,'extraImages',paths-0),
    revision=rev where id=rid and space=scope;
  update meal_buddy.spaces set revision=rev where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
revoke execute on function meal_buddy.archive_photos(jsonb,uuid) from public,anon;
grant execute on function meal_buddy.archive_photos(jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case
    when act='archivePhotos' then meal_buddy.archive_photos(args,expected)
    when act='reorderTags' then meal_buddy.reorder_tags(args,expected)
    when act='patchRecipeTags' then meal_buddy.patch_recipe_tags(args,expected)
    when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    when act in ('saveTag','deleteTag') then meal_buddy.change_tag(act,args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
