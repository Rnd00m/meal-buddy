begin;
-- Keep the existing text for older clients and enforce its visible character limit.
create or replace function meal_buddy.clean_recipe(r jsonb, scope uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  doc jsonb := meal_buddy.clean_recipe_base(r,scope);
  description text := btrim(r->>'description', E' \t\r\n');
  formatted text := r->>'descriptionHtml';
begin
  if not (r ? 'description') then return doc; end if;
  if jsonb_typeof(r->'description') <> 'string' or length(description)>2000 then
    raise exception 'Description invalide';
  end if;
  doc := doc || jsonb_build_object('description', description);
  if description<>'' and coalesce(formatted,'')<>'' then
    if jsonb_typeof(r->'descriptionHtml') <> 'string' or length(formatted)>64000
      or regexp_replace(formatted,'</?(p|strong|ol|ul|li)>|<br>', '', 'g') like '%<%' then
      raise exception 'Format de description invalide';
    end if;
    doc := doc || jsonb_build_object('descriptionHtml',formatted);
  end if;
  return doc;
end $$;

create or replace function meal_buddy.preserve_description() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := jsonb_set(new.body,'{description}',old.body->'description');
  if old.body ? 'descriptionHtml' then
    new.body := jsonb_set(new.body,'{descriptionHtml}',old.body->'descriptionHtml');
  end if;
  return new;
end $$;
commit;
