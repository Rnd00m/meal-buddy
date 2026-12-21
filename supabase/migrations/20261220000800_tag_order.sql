begin;
-- Tag edits replace the document. Preserve the position on rename or recolor.
create function meal_buddy.keep_tag_position() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := jsonb_set(new.body,'{position}',old.body->'position');
  return new;
end $$;
revoke execute on function meal_buddy.keep_tag_position() from public,anon,authenticated;
create trigger keep_tag_position before update of body on meal_buddy.items
  for each row when (old.kind='tags' and old.body ? 'position'
    and new.body is not null and not (new.body ? 'position'))
  execute function meal_buddy.keep_tag_position();

create function meal_buddy.reorder_tags(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  rev bigint;
  ids jsonb := args->'ids';
  total bigint;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  select revision+1 into rev from meal_buddy.spaces where id=scope for update;

  -- A complete permutation excludes duplicates, foreign IDs and stale lists.
  if jsonb_typeof(ids) is distinct from 'array' then raise exception 'Ordre des tags invalide'; end if;
  select count(*) into total from meal_buddy.items
    where space=scope and kind='tags' and body is not null;
  if total<>jsonb_array_length(ids) or exists (
    select from meal_buddy.items where space=scope and kind='tags' and body is not null
      and not (ids ? id::text)
  ) then raise exception 'Les tags ont changé. Vérifiez la liste et réessayez.'; end if;

  update meal_buddy.items i set body=jsonb_set(i.body,'{position}',to_jsonb(t.pos)),revision=rev
    from jsonb_array_elements_text(ids) with ordinality as t(tag_id,pos)
    where i.id=t.tag_id::uuid and i.space=scope and i.kind='tags' and i.body is not null
      and i.body->'position' is distinct from to_jsonb(t.pos);
  if found then
    update meal_buddy.spaces set revision=rev where id=scope;
    update public.meal_signals set stamp=gen_random_uuid()
      where user_id in (select id from meal_buddy.profiles where space=scope);
  end if;
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
revoke execute on function meal_buddy.reorder_tags(jsonb,uuid) from public,anon;
grant execute on function meal_buddy.reorder_tags(jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case
    when act='reorderTags' then meal_buddy.reorder_tags(args,expected)
    when act='patchRecipeTags' then meal_buddy.patch_recipe_tags(args,expected)
    when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    when act in ('saveTag','deleteTag') then meal_buddy.change_tag(act,args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
