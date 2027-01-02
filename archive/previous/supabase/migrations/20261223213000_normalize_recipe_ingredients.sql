begin;

-- One-time backfill. Keep the array order, quantities and any other fields.
create function pg_temp.normalize_ingredient(item jsonb) returns jsonb
language plpgsql as $$
declare
  label text := btrim(regexp_replace(item->>'name', '\s+', ' ', 'g'));
  unit text := lower(btrim(item->>'unit'));
  connector constant text := '^(de (la |l[''’] *)?|des |du |d[''’] *|l[''’] *)';
  parts text[];
  product text;
begin
  if unit in ('pièce','pièces','unité','unités','u') then unit := ''; end if;
  if unit = '' then
    parts := regexp_match(label,
      '^(?:petite?s? |grosses? |grandes? )?(sachets?|pincées?|poignées?|bottes?|tranches?|feuilles?|doses?|gouttes?|têtes?|bûches?|boules?|verres?|tasses?|pots?|bo[iî]tes?|paquets?|barquettes?|branches?|brins?|plaques?|tablettes?|bouteilles?|rouleaux?|cubes?|rondelles?|filets?|briques?|flacons?|bâtons?|portions?|barres?|bols?|louches?|pointes?|gousses?|bouquets?|morceaux?|cuillères? à (?:soupe|café)|c\.? à (?:soupe|café)|kg|g|gr|ml|cl|dl|l) (?:rases? |bombées? )?(.+)$','i');
    if parts is not null and (item->>'qty' is not null or parts[2] ~* connector)
      and (parts[1] !~* '^filet' or regexp_replace(parts[2],connector,'','i') ~* '^(huile|vinaigre|citron|jus|eau|crème)\M') then
      unit := lower(parts[1]);
      label := parts[2];
    end if;
  end if;
  unit := case
    when unit ~ '^(cuillères? à soupe|c\.? à soupe|càs|cas)$' then 'c. à soupe'
    when unit ~ '^(cuillères? à café|c\.? à café|càc|cac)$' then 'c. à café'
    when unit ~ '^(gr\.?|grammes?)$' then 'g'
    when unit ~ '^kilo(gramme)?s?$' then 'kg'
    when unit ~ '^litres?$' then 'l'
    when unit ~ '^millilitres?$' then 'ml'
    when unit ~ '^centilitres?$' then 'cl'
    when unit ~ '^décilitres?$' then 'dl'
    when unit = 'morceaux' then 'morceau'
    when unit = 'bou.' then 'bouquet'
    when unit = 'gou.' then 'gousse'
    when unit ~ '^bo[iî]tes?$' then 'boîte'
    when unit ~ '^(sachet|pincée|poignée|botte|tranche|feuille|dose|goutte|tête|bûche|boule|verre|tasse|pot|paquet|barquette|branche|brin|plaque|tablette|bouteille|rouleau|cube|rondelle|filet|brique|flacon|bâton|portion|barre|bol|louche|pointe|gousse|bouquet)s$' then left(unit,-1)
    else unit end;
  product := coalesce(nullif(regexp_replace(label,connector,'','i'),''), label);
  if product !~ '^(Nutella|Maïzena|Tabasco|Philadelphia|Kiri|Coca-Cola|Ricard|Chimay|La Vache qui rit|[[:upper:]]{2,})\M' then
    product := lower(left(product,1)) || substr(product,2);
  end if;
  return item || jsonb_build_object('name',product,'unit',unit);
end $$;

-- Bypass recipe save, which would clear shopping checklists.
do $$
declare
  scope uuid;
  rev bigint;
begin
  for scope in select distinct space from meal_buddy.items where kind='recipes' order by space loop
    select revision+1 into rev from meal_buddy.spaces where id=scope for update;
    with normalized as materialized (
      select id, (select jsonb_agg(pg_temp.normalize_ingredient(value) order by ordinality)
                  from jsonb_array_elements(body->'ingredients') with ordinality) as ingredients
      from meal_buddy.items where space=scope and kind='recipes'
    )
    update meal_buddy.items i set body=jsonb_set(i.body,'{ingredients}',n.ingredients), revision=rev
      from normalized n where i.space=scope and i.kind='recipes' and i.id=n.id
      and n.ingredients <> i.body->'ingredients';
    if found then
      update meal_buddy.spaces set revision=rev where id=scope;
      update public.meal_signals set stamp=gen_random_uuid()
        where user_id in (select id from meal_buddy.profiles where space=scope);
    end if;
  end loop;
end $$;

drop function pg_temp.normalize_ingredient(jsonb);
commit;
