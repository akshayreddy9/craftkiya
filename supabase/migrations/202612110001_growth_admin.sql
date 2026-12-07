-- Batch 5: festival-reminder sign-ups (audit CK-46), Studio audit log (CK-30) and cancel reasons.
-- Safe to run more than once. The app keeps working before this is applied: sign-ups and audit entries are simply not stored.

-- 1. Reminder sign-ups. Written only by the server (service key) after an explicit consent tick; never readable by the public.
create table if not exists public.marketing_signups (
  id uuid primary key default gen_random_uuid(),
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or phone ~ '^\+?[0-9]{10,13}$'),
  channels text[] not null default '{}' check (channels <@ array['email', 'whatsapp']::text[]),
  source text not null default 'footer' check (length(source) <= 60),
  consent_text text not null check (length(consent_text) <= 500),
  consented_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint marketing_signups_contact check (email is not null or phone is not null)
);
create unique index if not exists marketing_signups_email_idx on public.marketing_signups (lower(email)) where email is not null;
create unique index if not exists marketing_signups_phone_idx on public.marketing_signups (phone) where phone is not null;

alter table public.marketing_signups enable row level security;
drop policy if exists "Admins read sign-ups" on public.marketing_signups;
create policy "Admins read sign-ups" on public.marketing_signups for select to authenticated using ((select public.is_admin()));
drop policy if exists "Admins update sign-ups" on public.marketing_signups;
create policy "Admins update sign-ups" on public.marketing_signups for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete sign-ups" on public.marketing_signups;
create policy "Admins delete sign-ups" on public.marketing_signups for delete to authenticated using ((select public.is_admin()));

-- 2. Audit log: every change an admin makes to shop data, written by triggers so no Studio action can skip it.
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  table_name text not null,
  row_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_row_idx on public.audit_log (table_name, row_id);

alter table public.audit_log enable row level security;
drop policy if exists "Admins read the audit log" on public.audit_log;
create policy "Admins read the audit log" on public.audit_log for select to authenticated using ((select public.is_admin()));
-- No insert, update or delete policies: entries come only from the trigger below and can't be edited from the app.

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_changes jsonb;
begin
  -- Only admin sessions are logged; customers, payment webhooks and the service key are not.
  if auth.uid() is null or not public.is_admin() then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb)
      into v_changes
    from jsonb_each(v_new) n
    where n.key not in ('updated_at') and (v_old -> n.key) is distinct from n.value;
    if v_changes = '{}'::jsonb then
      return null;
    end if;
  else
    v_changes := coalesce(v_new, v_old);
  end if;
  insert into public.audit_log (actor_id, table_name, row_id, action, changes)
  values (auth.uid(), tg_table_name, coalesce(v_new, v_old) ->> 'id', lower(tg_op), v_changes);
  return null;
end;
$$;
revoke all on function public.write_audit_log() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['orders', 'order_items', 'products', 'product_variants', 'coupons', 'site_settings', 'site_banners', 'faqs', 'reviews', 'marketing_signups']
  loop
    execute format('drop trigger if exists audit_changes on public.%I', t);
    execute format('create trigger audit_changes after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t);
  end loop;
end;
$$;

-- 3. Why an order was cancelled (the Studio requires a reason).
alter table public.orders add column if not exists cancel_reason text check (cancel_reason is null or length(cancel_reason) <= 300);
