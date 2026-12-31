-- Meal Buddy | Inventaire V1 avant le correctif 20261230100000_cookbook_ownership
-- Une seule instruction de lecture sur PostgreSQL. Rejouer avant le gel et sous gel.
-- Utiliser un accès contrôlé capable de lire toutes les lignes des trois schémas.
-- Les résultats sont agrégés. Aucun lien, identifiant, contenu ou secret en sortie.
-- Le schéma changé, passer au vérificateur dédié. Cette requête ne valide ni la V2,
-- ni les octets des photos, ni les files hors ligne.
WITH live AS (
 SELECT id,space,kind,body FROM meal_buddy.items WHERE body IS NOT NULL
), recipes AS (
 SELECT * FROM live WHERE kind='recipes'
), baskets AS (
 SELECT * FROM live WHERE kind='baskets'
), lines AS (
 SELECT r.id, i.value AS x FROM recipes r CROSS JOIN LATERAL jsonb_array_elements(r.body->'ingredients') i
), steps AS (
 SELECT r.id, t FROM recipes r CROSS JOIN LATERAL regexp_split_to_table(r.body->>'steps',E'\\r?\\n\\s*\\r?\\n') t WHERE btrim(t)<>''
), meal_links AS (
 SELECT b.id, m->>'recipeId' AS rid, m->>'id' AS mid FROM baskets b CROSS JOIN LATERAL jsonb_array_elements(b.body->'meals') m
), fan_links AS (
 SELECT r.id, f.email, (SELECT count(*) FROM meal_buddy.profiles p JOIN auth.users u ON u.id=p.id WHERE r.space IN (p.id,p.space) AND lower(u.email)=lower(f.email)) AS candidates FROM recipes r CROSS JOIN LATERAL jsonb_array_elements_text(r.body->'fans') f(email)
), object_refs AS (
 SELECT id,space,body->>'image' AS path FROM recipes WHERE coalesce(body->>'image','') <> ''
 UNION ALL
 SELECT r.id,r.space,g.path FROM recipes r CROSS JOIN LATERAL
 jsonb_array_elements_text(coalesce(r.body->'extraImages','[]'::jsonb)) g(path)
), local_files AS (
 SELECT * FROM object_refs WHERE path !~* '^https?://'
), objects AS (
 SELECT name,owner_id,metadata FROM storage.objects WHERE bucket_id='meal-photos'
), per_space AS (
 SELECT s.id,s.family <> '' AS family,
 (SELECT count(*) FROM meal_buddy.profiles p WHERE p.space=s.id) AS members,
 (SELECT count(*) FROM recipes r WHERE r.space=s.id) AS recipes,
 (SELECT count(*) FROM baskets b WHERE b.space=s.id) AS baskets,
 (SELECT count(*) FROM object_refs o WHERE o.space=s.id) AS photos
 FROM meal_buddy.spaces s
)
SELECT
 now() AS observed_at,
 current_setting('server_version') AS pg_version,
 (SELECT count(*) FROM auth.users) AS accounts,
 (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL) AS confirmed,
 (SELECT count(*) FROM meal_buddy.profiles) AS profiles,
 (SELECT count(*) FROM auth.users u LEFT JOIN meal_buddy.profiles p ON p.id=u.id WHERE p.id IS NULL) AS missing_profile,
 (SELECT count(*) FROM meal_buddy.profiles p WHERE p.id=p.space) AS account_is_active_space,
 (SELECT count(*) FROM meal_buddy.user_permissions WHERE permission='invite_users') AS can_invite,
 (SELECT count(*) FROM meal_buddy.signup_invitations WHERE expires_at>now()) AS signup_unexpired,
 (SELECT count(*) FROM meal_buddy.invites WHERE expires>now()) AS family_unexpired,
 (SELECT count(*) FROM meal_buddy.invites i JOIN auth.users u ON i.reserved_by=u.id
   WHERE i.expires>now() AND u.email_confirmed_at IS NULL) AS reserved_unconfirmed,
 (SELECT jsonb_agg(to_jsonb(p)-'id' ORDER BY family DESC,recipes DESC,members DESC) FROM per_space p) AS books,
 (SELECT count(*) FROM meal_buddy.items WHERE body IS NULL) AS deleted,
 (SELECT count(*) FROM meal_buddy.items WHERE substring(id::text,15,1)<>'7') AS non_v7_items,
 (SELECT count(*) FROM meal_buddy.items i LEFT JOIN meal_buddy.spaces s ON s.id=i.space WHERE s.id IS NULL) AS orphan_items,
 (SELECT count(*) FROM recipes) AS recipes,
 (SELECT count(*) FROM recipes WHERE nullif(body->>'descriptionHtml','') IS NOT NULL) AS html_descriptions,
 (SELECT count(*) FROM baskets) AS baskets,
 (SELECT count(*) FROM meal_links) AS meals,
 (SELECT count(*) FROM meal_links m JOIN baskets b ON m.id=b.id
  WHERE NOT EXISTS (SELECT 1 FROM recipes r WHERE r.space=b.space AND r.id::text=m.rid)) AS bad_meal_links,
 (SELECT count(*) FROM live WHERE kind='tags') AS tags,
 (SELECT count(*) FROM recipes r CROSS JOIN LATERAL jsonb_array_elements_text(r.body->'tagIds') t(tag)) AS tag_links,
 (SELECT count(*) FROM recipes r CROSS JOIN LATERAL jsonb_array_elements_text(r.body->'tagIds') t(tag)
  WHERE NOT EXISTS (SELECT 1 FROM live v WHERE v.kind='tags' AND v.space=r.space AND v.id::text=t.tag)) AS bad_tag_links,
 (SELECT count(*) FROM recipes WHERE coalesce(body->>'image','')='') AS no_cover,
 (SELECT count(*) FROM object_refs WHERE path ~* '^https?://') AS external_photos,
 (SELECT count(*) FROM local_files) AS photo_references,
 (SELECT count(DISTINCT path) FROM local_files) AS photo_paths,
 (SELECT count(*) FROM objects) AS stored_objects,
 (SELECT count(DISTINCT owner_id) FROM objects) AS photo_owners,
 (SELECT count(*) FROM objects WHERE owner_id IS NOT NULL) AS objects_with_owner,
 (SELECT sum((metadata->>'size')::bigint) FROM objects) AS bytes_listed,
 (SELECT count(*) FROM local_files f WHERE NOT EXISTS (SELECT 1 FROM objects o WHERE o.name=f.path)) AS missing_objects,
 (SELECT count(*) FROM objects o WHERE NOT EXISTS (SELECT 1 FROM local_files f WHERE f.path=o.name)) AS unlinked_objects,
 (SELECT count(*) FROM lines) AS ingredient_lines,
 (SELECT count(*) FROM lines WHERE x->>'qty' IS NULL) AS null_qty,
 (SELECT count(*) FROM steps) AS steps,
 (SELECT count(*) FROM recipes WHERE NOT EXISTS (SELECT 1 FROM steps s WHERE s.id=recipes.id)) AS empty_steps,
 (SELECT count(*) FROM lines WHERE NULLIF(btrim(x->>'name'),'') IS NULL) AS missing_ingredient_name,
 (SELECT sum(jsonb_array_length(body->'manualItems')) FROM baskets) AS manual_items,
 (SELECT sum(jsonb_array_length(body->'checked')) FROM baskets) AS checked,
 (SELECT sum(jsonb_array_length(body->'shoppingOrder')) FROM baskets) AS ordered,
 (SELECT sum(cardinality(shopping_history)) FROM meal_buddy.spaces) AS history_entries,
 (SELECT count(*)-count(DISTINCT (id,rid)) FROM meal_links) AS repeat_recipe_in_basket,
 (SELECT count(*)-count(DISTINCT mid) FROM meal_links) AS repeated_or_missing_meal_id,
 (SELECT count(*) FROM fan_links) AS favorites,
 (SELECT count(*) FROM fan_links WHERE candidates<>1) AS unresolved,
 (SELECT count(*) FROM (SELECT id, lower(email) FROM fan_links GROUP BY 1,2 HAVING count(*)>1) d) AS duplicate_pairs,
 (SELECT count(*) FROM meal_buddy.invites WHERE expires>now() AND issuer_no IS NULL) AS no_issuer_family,
 (SELECT count(*) FROM auth.identities i JOIN meal_buddy.profiles p ON i.user_id=p.id) AS linked_auth_identities,
 (SELECT count(*) FROM auth.users u WHERE EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id=u.id AND i.provider='email')) AS accounts_with_email_identity;
