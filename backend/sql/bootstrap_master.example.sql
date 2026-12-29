-- Run in the Supabase SQL editor after management_access.sql.
-- Replace this email with the intended master account's confirmed Supabase Auth email.
do $$
declare
  master_email text := 'master@example.com';
  master_user uuid;
  workspace uuid;
begin
  select id into strict master_user from auth.users
    where lower(email) = lower(master_email) and email_confirmed_at is not null;
  select id into strict workspace from public.companies where slug = 'nexora';

  insert into public.workspace_memberships (company_id, user_id, role, enabled)
    values (workspace, master_user, 'master_admin', true)
    on conflict (company_id, user_id) do update
    set role = 'master_admin', enabled = true, updated_at = now();

  insert into public.workspace_audit (company_id, actor_id, actor_email, action, target_id)
    values (workspace, master_user, master_email, 'access.master_bootstrapped', master_user);
end $$;
