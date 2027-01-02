begin;
-- Apply only the user's additions and removals, preserving concurrent edits.
create function meal_buddy.patch_recipe_tags(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  rev bigint;
  rid uuid := (args->>'id')::uuid;
  added jsonb := args->'added';
  removed jsonb := args->'removed';
  ids jsonb;
  updated jsonb;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  select revision+1 into rev from meal_buddy.spaces where id=scope for update;
  select coalesce(body->'tagIds','[]'::jsonb) into ids from meal_buddy.items
    where id=rid and space=scope and kind='recipes' and body is not null;
  if not found then raise exception 'Recette introuvable'; end if;

  if jsonb_typeof(added) is distinct from 'array' or jsonb_typeof(removed) is distinct from 'array'
    then raise exception 'Tags invalides'; end if;
  if jsonb_array_length(added)>50 or jsonb_array_length(removed)>50
    or exists (select from jsonb_array_elements(removed) where jsonb_typeof(value)<>'string' or added ? (value#>>'{}'))
    or jsonb_array_length(added) <> (select count(*) from meal_buddy.items
      where space=scope and kind='tags' and body is not null and added ? id::text)
    then raise exception 'Tags invalides ou supprimés. Vérifiez la sélection.'; end if;
  select coalesce(jsonb_agg(value order by pos),'[]'::jsonb) into updated
    from jsonb_array_elements_text(ids || added) with ordinality as tags(value,pos)
    where not (removed ? value) and (pos<=jsonb_array_length(ids) or not (ids ? value));
  if jsonb_array_length(updated)>50 then raise exception 'Maximum 50 tags par recette.'; end if;
  if updated <> ids then
    update meal_buddy.items set body=jsonb_set(body,'{tagIds}',updated),revision=rev where id=rid;
    update meal_buddy.spaces set revision=rev where id=scope;
    update public.meal_signals set stamp=gen_random_uuid()
      where user_id in (select id from meal_buddy.profiles where space=scope);
  end if;
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
revoke execute on function meal_buddy.patch_recipe_tags(jsonb,uuid) from public,anon;
grant execute on function meal_buddy.patch_recipe_tags(jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case
    when act='patchRecipeTags' then meal_buddy.patch_recipe_tags(args,expected)
    when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    when act in ('saveTag','deleteTag') then meal_buddy.change_tag(act,args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
