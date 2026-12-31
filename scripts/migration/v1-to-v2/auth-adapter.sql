-- Optional Auth adapter for an isolated Supabase candidate AFTER schema promotion.
-- Install only after retiring the old auth triggers. Never run on the V1 database.
create function meal_buddy.auth_signup_v2() returns trigger
language plpgsql security definer set search_path=pg_catalog,meal_buddy as $$
declare
  link text;
  invitation meal_buddy.invitations%rowtype;
  account uuid;
  personal_book uuid;
  stamp uuid;
begin
  update deployment set first_write=coalesce(first_write,clock_timestamp()) where opened;
  if not found then raise exception 'Maintenance'; end if;
  if new.email is null or new.email_confirmed_at is not null or
     (new.raw_user_meta_data ? 'signup_invitation') = (new.raw_user_meta_data ? 'family_invitation')
  then raise exception 'Invitation requise'; end if;
  link:=coalesce(new.raw_user_meta_data->>'signup_invitation',new.raw_user_meta_data->>'family_invitation');
  select * into strict invitation from invitations i
    where i.digest=encode(sha256(convert_to(link,'UTF8')),'hex') and i.reserved is null
      and i.expires>clock_timestamp() and i.allows_signup
      and (i.email is null or lower(i.email)=lower(new.email))
      and (i.book is null)=(new.raw_user_meta_data ? 'signup_invitation')
      and (i.book is null or exists(select from books where id=i.book and manager=i.issuer))
      and ((i.legacy and i.book is null and i.issuer is null) or
        exists(select from permissions where user_id=i.issuer and permission='invite_users'))
    for update;
  -- 48 bits of Unix milliseconds, version 7, RFC variant and fresh random bits.
  select ids[1],ids[2],ids[3] into account,personal_book,stamp from (
    select array_agg((lpad(to_hex(floor(extract(epoch from clock_timestamp())*1000)::bigint),12,'0') ||
    '7'||substr(replace(gen_random_uuid()::text,'-',''),14))::uuid) ids from generate_series(1,3)
  ) generated;
  insert into users values(account,coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),200),''),'Chef'),new.email,false);
  insert into user_identities values('supabase',new.id::text,account);
  insert into books(id,family,manager,stamp) values(personal_book,'',account,stamp);
  insert into members(book,person,personal,active) values(personal_book,account,true,true);
  update invitations set reserved=account where digest=invitation.digest;
  new.raw_user_meta_data:=new.raw_user_meta_data-'signup_invitation'-'family_invitation';
  return new;
end $$;
revoke all on function meal_buddy.auth_signup_v2() from public;
create trigger meal_buddy_signup_v2 before insert on auth.users for each row execute function meal_buddy.auth_signup_v2();
