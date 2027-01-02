begin;
-- Only clear the expired generic thumbnail when it is the entire gallery.
-- Avoid the normal recipe save action, which also resets shopping checklists.
do $$
declare
  placeholder constant text := 'https://www.marmiton.org/assets/images/default-recipe-picture_80x80-6PRRwF3.jpg';
  scope uuid;
  rev bigint;
begin
  for scope in
    select distinct space from meal_buddy.items
    where kind='recipes' and body->>'image'=placeholder
      and coalesce(body->'extraImages','[]'::jsonb)='[]'::jsonb
    order by space
  loop
    select revision+1 into rev from meal_buddy.spaces where id=scope for update;
    update meal_buddy.items set body=jsonb_set(body,'{image}','""'::jsonb), revision=rev
      where space=scope and kind='recipes' and body->>'image'=placeholder
        and coalesce(body->'extraImages','[]'::jsonb)='[]'::jsonb;
    if found then
      update meal_buddy.spaces set revision=rev where id=scope;
      update public.meal_signals set stamp=gen_random_uuid()
        where user_id in (select id from meal_buddy.profiles where space=scope);
    end if;
  end loop;
end $$;
commit;
