begin;
-- Private files can only be accessed in the current space. A live recipe
-- reference prevents a Storage delete until after the database commit.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('meal-photos','meal-photos',false,204800,array['image/webp']);
create function meal_buddy.photo_in_use(path text) returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from meal_buddy.items where space=meal_buddy.active_space() and kind='recipes' and body->>'image'=path) $$;
create policy meal_read on storage.objects for select to authenticated
 using (bucket_id='meal-photos' and split_part(name,'/',1)=(select meal_buddy.active_space())::text);
create policy meal_upload on storage.objects for insert to authenticated
 with check (bucket_id='meal-photos' and split_part(name,'/',1)=(select meal_buddy.active_space())::text
   and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]webp$');
create policy meal_delete on storage.objects for delete to authenticated
 using (bucket_id='meal-photos' and split_part(name,'/',1)=(select meal_buddy.active_space())::text
   and not meal_buddy.photo_in_use(name));

revoke execute on function meal_buddy.photo_in_use(text) from public,anon;
grant execute on function meal_buddy.photo_in_use(text) to authenticated;
commit;
