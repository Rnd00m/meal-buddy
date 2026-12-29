create or replace function meal_buddy.manual_item(args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope uuid;
  bid uuid := (args->>'basket')::uuid;
  article text := trim(regexp_replace(args->>'name','[[:space:]]+',' ','g'));
  k text := 'manual:' || article;
  original text := args->>'original';
  old_key text := 'manual:' || original;
  doc jsonb;
  entries jsonb;
  history text[];
  rev bigint;
begin
  select space into scope from meal_buddy.profiles where id=auth.uid() for update;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  if jsonb_typeof(args->'name') is distinct from 'string' or length(article) not between 1 and 120
    or (original is null and jsonb_typeof(args->'add') is distinct from 'boolean')
    or (original is not null and jsonb_typeof(args->'original') <> 'string') then raise exception 'Article invalide'; end if;
  select revision+1,shopping_history into rev,history from meal_buddy.spaces where id=scope for update;
  select body into doc from meal_buddy.items where id=bid and space=scope and kind='baskets';
  if doc is null then raise exception 'Panier introuvable'; end if;
  entries := coalesce(doc->'manualItems','[]');
  if original is not null then
    if not (entries ? original) then raise exception 'Cet article a déjà été modifié ou retiré.'; end if;
    if exists(select from jsonb_array_elements_text(entries) where value<>original and lower(value)=lower(article))
      then raise exception 'Cet article est déjà dans la liste.'; end if;

    -- Replace in place so sorting and check marks survive a rename.
    entries := to_jsonb(array_replace(array(select jsonb_array_elements_text(entries)),original,article));
    doc := jsonb_set(doc,'{checked}',to_jsonb(array_replace(
      array(select jsonb_array_elements_text(doc->'checked')),old_key,k)));
    if doc ? 'shoppingOrder' then
      doc := jsonb_set(doc,'{shoppingOrder}',to_jsonb(array_replace(
        array(select jsonb_array_elements_text(doc->'shoppingOrder')),old_key,k)));
    end if;
  elsif (args->>'add')::boolean then
    if not exists(select from jsonb_array_elements_text(entries) where lower(value)=lower(article)) then
      if jsonb_array_length(entries)>=500 then raise exception 'Limite de 500 articles manuels atteinte.'; end if;
      entries := entries || jsonb_build_array(article);
    end if;
  else
    entries := entries - article;
    doc := jsonb_set(doc,'{checked}',(doc->'checked') - k);
    if doc ? 'shoppingOrder' then doc := jsonb_set(doc,'{shoppingOrder}',(doc->'shoppingOrder') - k); end if;
  end if;
  if original is not null or (args->>'add')::boolean then
    history := array_prepend(article,array(select v from unnest(history) with ordinality h(v,n)
      where lower(v)<>lower(article) order by n limit 499));
  end if;
  update meal_buddy.items set body=jsonb_set(doc,'{manualItems}',entries),revision=rev where id=bid;
  update meal_buddy.spaces set revision=rev,shopping_history=history where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id in (select id from meal_buddy.profiles where space=scope);
  return jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=auth.uid()));
end $$;
