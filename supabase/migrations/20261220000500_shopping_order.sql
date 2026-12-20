begin;
-- Keep the custom order separate from the meals and never overwrite a concurrent check.
create function meal_buddy.reorder_shopping(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  bid uuid := (args->>'basket')::uuid;
  keys jsonb := args->'keys';
  doc jsonb;
  rev bigint;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  select revision+1 into rev from meal_buddy.spaces where id=scope for update;
  select body into doc from meal_buddy.items where id=bid and space=scope and kind='baskets';
  if doc is null then raise exception 'Panier introuvable'; end if;

  if jsonb_typeof(keys) is distinct from 'array' or jsonb_typeof(args->'checked') is distinct from 'boolean'
    or jsonb_array_length(keys) not between 1 and 10000
    or exists(select 1 from jsonb_array_elements(keys) where jsonb_typeof(value)<>'string' or length(value#>>'{}') not between 1 and 800)
    or (select count(distinct value) from jsonb_array_elements(keys))<>jsonb_array_length(keys)
    then raise exception 'Ordre des articles invalide'; end if;

  if (args->>'checked')::boolean then
    -- Only a permutation of the current checked keys may change their order.
    if not (keys @> (doc->'checked') and (doc->'checked') @> keys)
      then raise exception 'La liste a changé. Réessayez le déplacement.'; end if;
    doc := jsonb_set(doc,'{checked}',keys);
  else
    doc := jsonb_set(doc,'{shoppingOrder}',keys);
  end if;
  update meal_buddy.items set body=doc, revision=rev where id=bid;
  update meal_buddy.spaces set revision=rev where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;

revoke execute on function meal_buddy.reorder_shopping(jsonb,uuid) from public,anon;
grant execute on function meal_buddy.reorder_shopping(jsonb,uuid) to authenticated;

create or replace function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$
  select case when act='reorder' then meal_buddy.reorder_shopping(args,expected)
    else meal_buddy.write_change(act,args,expected) end
$$;
commit;
