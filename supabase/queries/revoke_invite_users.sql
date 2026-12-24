-- Run manually in the Supabase SQL editor after replacing the example address.
delete from meal_buddy.user_permissions g
using meal_buddy.profiles p, auth.users u
where g.profile_no = p.profile_no and p.id = u.id
  and lower(u.email) = lower('account@example.com')
  and g.permission = 'invite_users'
returning g.permission;
