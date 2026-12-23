begin;

-- Keep the existing recipe validation and the total read by older clients.
alter function meal_buddy.clean_recipe(jsonb,uuid) rename to clean_recipe_without_durations;
create function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  doc jsonb := meal_buddy.clean_recipe_without_durations(r,scope);
  field text;
  total integer := 0;
begin
  foreach field in array array['prepMinutes','cookMinutes'] loop
    if r ? field then
      if jsonb_typeof(r->field) <> 'number' or (r->>field) !~ '^[0-9]{1,5}$' then
        raise exception 'Durée invalide';
      end if;
      total := total + (r->>field)::integer;
      doc := doc || jsonb_build_object(field,r->field);
    end if;
  end loop;
  if total > 10000 then raise exception 'Durée invalide'; end if;
  if not (r ?& array['prepMinutes','cookMinutes']) then
    total := greatest(total,(doc->>'minutes')::integer);
  end if;
  return doc || jsonb_build_object('minutes',total);
end $$;
revoke execute on function meal_buddy.clean_recipe(jsonb,uuid) from public,anon,authenticated;

-- A legacy client can edit other fields without losing a known split.
-- If it changed the total, the old breakdown no longer applies.
create function meal_buddy.preserve_durations() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := new.body || jsonb_strip_nulls(jsonb_build_object(
    'prepMinutes',old.body->'prepMinutes','cookMinutes',old.body->'cookMinutes'));
  return new;
end $$;
revoke execute on function meal_buddy.preserve_durations() from public,anon,authenticated;
create trigger preserve_durations before update of body on meal_buddy.items
  for each row when (old.kind='recipes' and old.body ?| array['prepMinutes','cookMinutes']
    and new.body->'minutes'=old.body->'minutes'
    and not (new.body ?| array['prepMinutes','cookMinutes']))
  execute function meal_buddy.preserve_durations();

commit;
