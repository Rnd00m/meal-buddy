begin;

alter function meal_buddy.clean_recipe(jsonb,uuid) rename to clean_recipe_base;
create function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  doc jsonb := meal_buddy.clean_recipe_base(r,scope);
  description text := btrim(r->>'description', E' \t\r\n');
begin
  if not (r ? 'description') then return doc; end if;
  if jsonb_typeof(r->'description') <> 'string' or length(description) > 2000 then
    raise exception 'Description invalide';
  end if;
  return doc || jsonb_build_object('description', description);
end $$;
revoke execute on function meal_buddy.clean_recipe(jsonb,uuid) from public,anon,authenticated;

-- Older clients omit the field. An explicit empty string clears it.
create function meal_buddy.preserve_description() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := jsonb_set(new.body,'{description}',old.body->'description');
  return new;
end $$;
revoke execute on function meal_buddy.preserve_description() from public,anon,authenticated;
create trigger preserve_description before update of body on meal_buddy.items
  for each row when (old.kind='recipes' and old.body ? 'description'
    and new.body is not null and not (new.body ? 'description'))
  execute function meal_buddy.preserve_description();

commit;
