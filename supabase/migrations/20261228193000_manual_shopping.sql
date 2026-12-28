begin;
alter table meal_buddy.spaces add column shopping_history text[] not null default '{}';

create function meal_buddy.shopping_history() returns text[]
language sql stable security definer set search_path = '' as $$
  select shopping_history from meal_buddy.spaces where id=meal_buddy.active_space()
$$;
revoke execute on function meal_buddy.shopping_history() from public,anon;
grant execute on function meal_buddy.shopping_history() to authenticated;

create or replace function public.meal_sync(known_space uuid, since bigint) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select meal_buddy.read_changes(known_space,since)
    || jsonb_build_object('canInvite',meal_buddy.can_issue_signup(),
                          'shoppingHistory',meal_buddy.shopping_history())
$$;

create function meal_buddy.manual_item(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  bid uuid := (args->>'basket')::uuid;
  article text := trim(regexp_replace(args->>'name','[[:space:]]+',' ','g'));
  k text := 'manual:' || article;
  doc jsonb;
  entries jsonb;
  history text[];
  rev bigint;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  if jsonb_typeof(args->'name') is distinct from 'string' or length(article) not between 1 and 120
    or jsonb_typeof(args->'add') is distinct from 'boolean' then raise exception 'Article invalide'; end if;
  select revision+1,shopping_history into rev,history from meal_buddy.spaces where id=scope for update;
  select body into doc from meal_buddy.items where id=bid and space=scope and kind='baskets';
  if doc is null then raise exception 'Panier introuvable'; end if;
  entries := coalesce(doc->'manualItems','[]');
  if (args->>'add')::boolean then
    if not exists(select from jsonb_array_elements_text(entries) where lower(value)=lower(article)) then
      if jsonb_array_length(entries)>=500 then raise exception 'Limite de 500 articles manuels atteinte.'; end if;
      entries := entries || jsonb_build_array(article);
      history := array_prepend(article,array(select v from unnest(history) with ordinality h(v,n)
        where lower(v)<>lower(article) order by n limit 499));
    end if;
  else
    entries := entries - article;
    doc := jsonb_set(doc,'{checked}',(doc->'checked') - k);
    if doc ? 'shoppingOrder' then doc := jsonb_set(doc,'{shoppingOrder}',(doc->'shoppingOrder') - k); end if;
  end if;
  update meal_buddy.items set body=jsonb_set(doc,'{manualItems}',entries),revision=rev where id=bid;
  update meal_buddy.spaces set revision=rev,shopping_history=history where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
revoke execute on function meal_buddy.manual_item(jsonb,uuid) from public,anon;
grant execute on function meal_buddy.manual_item(jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case
    when act='manualItem' then meal_buddy.manual_item(args,expected)
    when act='archivePhotos' then meal_buddy.archive_photos(args,expected)
    when act='reorderTags' then meal_buddy.reorder_tags(args,expected)
    when act='patchRecipeTags' then meal_buddy.patch_recipe_tags(args,expected)
    when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    when act in ('saveTag','deleteTag') then meal_buddy.change_tag(act,args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
