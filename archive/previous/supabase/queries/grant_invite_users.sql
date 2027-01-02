-- Run manually in the Supabase SQL editor after replacing the example address.
insert into meal_buddy.user_permissions (profile_no, permission)
select p.profile_no, 'invite_users'
from meal_buddy.profiles p
join auth.users u on u.id = p.id
where lower(u.email) = lower('account@example.com')
  and u.email_confirmed_at is not null
on conflict do nothing
returning permission;
