-- Batch 1 security hardening: admin rights require MFA (audit CK-25).
-- Safe to run more than once.

-- Admin rights in the database also require a session that passed the second factor (aal2).
--    Even with a stolen password-only session, row-level security refuses every admin read and write.
--    Studio pages and actions already check this in the app; this is the second lock.
--    Run this AFTER the owner has set up the authenticator at /mfa (the /mfa screen itself does not need it).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'admin'
    );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;
