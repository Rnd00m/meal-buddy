begin;
-- Validate direct RPC calls as well as requests from the Vue form.
create function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare img text := r->>'image'; ingredient jsonb;
begin
  if not coalesce(jsonb_typeof(r->'title')='string' and length(trim(r->>'title')) between 1 and 200
     and jsonb_typeof(r->'category')='string' and length(r->>'category') between 1 and 200
     and jsonb_typeof(r->'steps')='string' and length(r->>'steps')<=30000
     and (r->>'servings')::int between 1 and 999 and (r->>'minutes')::int between 0 and 10000
     and jsonb_typeof(r->'ingredients')='array' and jsonb_array_length(r->'ingredients') between 1 and 200
     and jsonb_typeof(r->'image')='string' and length(img)<=3000,false)
     then raise exception 'Recette invalide'; end if;
  if img<>'' and img !~ '^https://[^/[:space:]]+' and not (
    img ~ ('^'||scope::text||'/[0-9a-f-]{36}[.]webp$') and exists(
      select 1 from storage.objects where bucket_id='meal-photos' and name=img))
    then raise exception 'Photo invalide'; end if;
  for ingredient in select value from jsonb_array_elements(r->'ingredients') loop
    if not coalesce(jsonb_typeof(ingredient->'name')='string' and length(trim(ingredient->>'name')) between 1 and 200
      and jsonb_typeof(ingredient->'unit')='string' and length(ingredient->>'unit')<=40
      and (ingredient->'qty'='null'::jsonb or (jsonb_typeof(ingredient->'qty')='number'
        and (ingredient->>'qty')::numeric>0 and (ingredient->>'qty')::numeric<=10000000)),false)
      then raise exception 'Ingrédient invalide'; end if;
  end loop;
  return jsonb_build_object('title',trim(r->>'title'),'category',r->>'category','steps',r->>'steps',
    'image',img,'ingredients',r->'ingredients','minutes',(r->>'minutes')::int,'servings',(r->>'servings')::int);
end $$;

create function meal_buddy.edit_basket(b jsonb, act text, args jsonb, scope uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare meals jsonb := b->'meals'; checked jsonb := b->'checked'; k text := args->>'key';
  mid text := args->>'id'; rid text := args->>'recipeId'; entry jsonb; n int;
begin
  if act='check' then
    if k is null or length(k)>800 or jsonb_typeof(args->'checked') is distinct from 'boolean'
      then raise exception 'Article invalide'; end if;
    checked := checked - k;
    if (args->>'checked')::boolean then checked := checked || jsonb_build_array(k); end if;
    return b || jsonb_build_object('checked',checked);
  end if;
  if act='remove' then
    select coalesce(jsonb_agg(m),'[]') into meals from jsonb_array_elements(meals) m where m->>'id' is distinct from mid;
  elsif act='meal' then
    n := (args->>'count')::int;
    if rid is null or rid !~ '^[a-f0-9-]{36}$' or n is null or n not between 1 and 999 or not exists(select 1 from meal_buddy.items
      where space=scope and kind='recipes' and id=rid::uuid and body is not null)
      then raise exception 'Repas invalide'; end if;
    if exists(select 1 from jsonb_array_elements(meals) m where m->>'recipeId'=rid and m->>'id' is distinct from mid)
      then raise exception 'Cette recette est déjà dans le panier.'; end if;
    entry := jsonb_build_object('id',coalesce(mid,gen_random_uuid()::text),'recipeId',rid,'count',n);
    if mid is null then meals := meals || jsonb_build_array(entry);
    else
      if not exists(select 1 from jsonb_array_elements(meals) m where m->>'id'=mid)
        then raise exception 'Repas supprimé'; end if;
      select jsonb_agg(case when m->>'id'=mid then entry else m end) into meals from jsonb_array_elements(meals) m;
    end if;
  else raise exception 'Action inconnue';
  end if;
  return b || jsonb_build_object('meals',meals,'checked','[]'::jsonb);
end $$;

-- Serialize mutations within a space, including the duplicate meal check.
create function meal_buddy.write_change(act text, args jsonb, expected uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  scope uuid; family_name text; rev bigint; mail text;
  title text := trim(args->>'title'); target text; invitation uuid;
  rid uuid := (args->>'id')::uuid; bid uuid := (args->>'basket')::uuid;
  doc jsonb; old_data jsonb; result jsonb := '{}'; item record;
  servings int := (args->>'defaultServings')::int;
begin
  select p.space,u.email into scope,mail from meal_buddy.profiles p join auth.users u on u.id=p.id
    where p.id=uid for update of p;
  if scope is null or scope is distinct from expected then raise exception 'Espace modifié. Actualisez la page.'; end if;
  select s.family,s.revision+1 into family_name,rev from meal_buddy.spaces s where s.id=scope for update;
  if act in ('family','basket') and (title is null or length(title) not between 1 and 200)
    then raise exception 'Nom invalide'; end if;

  case act
  when 'family' then
    if scope<>uid or family_name<>'' then raise exception 'Famille déjà active'; end if;
    update meal_buddy.spaces set family=title where id=scope;
  when 'invite' then
    target := lower(trim(args->>'email'));
    if family_name='' or target is null or length(target)>320 or target !~ '^[^@ ]+@[^@ ]+[.][^@ ]+$'
      then raise exception 'Invitation invalide'; end if;
    if exists(select from meal_buddy.profiles p join auth.users u on u.id=p.id
      where p.space=scope and lower(u.email)=target) then raise exception 'Déjà membre'; end if;
    insert into meal_buddy.invites(space,email) values(scope,target)
      on conflict (space,email) do update set code=gen_random_uuid(),expires=now()+interval '7 days'
      returning code into invitation;
    return jsonb_build_object('code',invitation);
  when 'join' then
    if scope<>uid or family_name<>'' then raise exception 'Famille déjà active'; end if;
    delete from meal_buddy.invites where code::text=args->>'code' and email=lower(mail)
      and expires>now() returning space into scope;
    if scope is null then raise exception 'Invitation invalide ou expirée'; end if;
    select s.revision+1 into rev from meal_buddy.spaces s where s.id=scope for update;
    update meal_buddy.profiles set space=scope where id=uid;
    delete from meal_buddy.invites where email=lower(mail);
  when 'leave' then
    if scope=uid then raise exception 'Le créateur reste dans sa famille'; end if;
    update meal_buddy.items set body=jsonb_set(body,'{fans}',(body->'fans') - mail),revision=rev
      where space=scope and kind='recipes' and (body->'fans') ? mail;
    update meal_buddy.profiles set space=uid where id=uid;
  when 'save','favorite','deleteRecipe' then
    if rid is not null then
      select body into old_data from meal_buddy.items where space=scope and kind='recipes' and id=rid;
    end if;
    if old_data is null and (rid is not null or act<>'save') then raise exception 'Recette introuvable'; end if;
    if act='favorite' then
      doc := old_data->'fans';
      doc := jsonb_set(old_data,'{fans}',case when doc ? mail then doc-mail else doc||jsonb_build_array(mail) end);
    elsif act='save' then
      doc := meal_buddy.clean_recipe(args->'recipe',scope) ||
        jsonb_build_object('fans',coalesce(old_data->'fans','[]'::jsonb));
    end if;
    if rid is null then
      insert into meal_buddy.items(space,kind,body,revision) values(scope,'recipes',doc,rev) returning id into rid;
    else
      update meal_buddy.items set body=doc,revision=rev where id=rid;
    end if;
    if old_data->>'image' is distinct from doc->>'image' then
      result := jsonb_build_object('removedPhoto',old_data->>'image');
    end if;
    if act='save' and old_data is not null then
      update meal_buddy.items set body=body||'{"checked":[]}'::jsonb,revision=rev
      where space=scope and kind='baskets' and (body->'meals') @> jsonb_build_array(jsonb_build_object('recipeId',rid));
    elsif act='deleteRecipe' then
      for item in select id,body from meal_buddy.items where space=scope and kind='baskets'
        and (body->'meals') @> jsonb_build_array(jsonb_build_object('recipeId',rid)) loop
        select coalesce(jsonb_agg(m),'[]') into doc from jsonb_array_elements(item.body->'meals') m
          where m->>'recipeId'<>rid::text;
        update meal_buddy.items set revision=rev, body=item.body||jsonb_build_object('meals',doc,
          'checked',case when doc='[]' then '[]'::jsonb else item.body->'checked' end)
          where id=item.id;
      end loop;
    end if;
  when 'basket','meal','check','remove','deleteBasket' then
    if act='meal' and bid is null then
      select id into bid from meal_buddy.items where space=scope and kind='baskets' and body is not null
        order by created desc limit 1;
    end if;
    if act='basket' or (act='meal' and bid is null) then
      if title is null or length(title) not between 1 and 200 or servings not between 1 and 999
        then raise exception 'Panier invalide'; end if;
      doc := jsonb_strip_nulls(jsonb_build_object('title',title,'defaultServings',servings,
        'meals','[]'::jsonb,'checked','[]'::jsonb));
      insert into meal_buddy.items(space,kind,body,revision) values(scope,'baskets',doc,rev) returning id into bid;
    else
      select body into doc from meal_buddy.items where space=scope and kind='baskets' and id=bid;
      if doc is null then raise exception 'Panier introuvable'; end if;
    end if;
    if act='deleteBasket' then doc := null;
    elsif act<>'basket' then doc := meal_buddy.edit_basket(doc,act,args,scope);
    end if;
    update meal_buddy.items set body=doc,revision=rev where id=bid;
    result := jsonb_build_object('basketId',bid);
  else raise exception 'Action inconnue';
  end case;
  update meal_buddy.spaces set revision=rev where id=scope;
  update public.meal_signals set stamp=gen_random_uuid()
    where user_id=uid or user_id in (select id from meal_buddy.profiles where space=scope);
  return result || jsonb_build_object('stamp',(select stamp from public.meal_signals where user_id=uid));
end $$;

-- PostgREST entry points, scoped to the current authenticated user.
create function public.meal_sync(known_space uuid, since bigint) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select meal_buddy.read_changes(known_space,since) $$;
create function public.meal_change(act text,args jsonb,expected uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select meal_buddy.write_change(act,args,expected) $$;
revoke all on all tables in schema meal_buddy from public,anon,authenticated;
revoke execute on all functions in schema meal_buddy from public,anon,authenticated;
grant execute on function meal_buddy.active_space(),meal_buddy.photo_in_use(text),
  meal_buddy.read_changes(uuid,bigint),meal_buddy.write_change(text,jsonb,uuid) to authenticated;
revoke execute on function public.meal_sync(uuid,bigint),public.meal_change(text,jsonb,uuid) from public,anon;
grant execute on function public.meal_sync(uuid,bigint),public.meal_change(text,jsonb,uuid) to authenticated;
commit;

