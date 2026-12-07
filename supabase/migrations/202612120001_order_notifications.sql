-- Needs the Batch 5 migration (202612110001_growth_admin.sql) applied first: it extends marketing_signups.
-- Batch 6: a log of every order email sent or attempted (audit CK-47), shown on each order in the Studio.
-- Safe to run more than once. Before this is applied, emails still send; they just aren't logged.

create table if not exists public.order_notifications (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('order_placed', 'order_paid', 'preview_ready', 'preview_approved', 'dispatched', 'delivered', 'review_request')),
  channel text not null default 'email' check (channel in ('email', 'whatsapp')),
  recipient text not null check (length(recipient) <= 254),
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists order_notifications_order_idx on public.order_notifications (order_id, created_at);

alter table public.order_notifications enable row level security;
drop policy if exists "Admins read order notifications" on public.order_notifications;
create policy "Admins read order notifications" on public.order_notifications for select to authenticated using ((select public.is_admin()));
-- Written only by the server (service key); no insert, update or delete policies.

-- Unsubscribe tokens for gifting reminders: one random token per sign-up, used in the link in every reminder.
alter table public.marketing_signups add column if not exists unsubscribe_token uuid not null default gen_random_uuid();
create unique index if not exists marketing_signups_token_idx on public.marketing_signups (unsubscribe_token);

-- Reminder campaigns sent from the Studio, so the same reminder isn't sent twice by mistake.
create table if not exists public.reminder_sends (
  id bigint generated always as identity primary key,
  campaign text not null check (length(campaign) between 2 and 80),
  signup_id uuid not null references public.marketing_signups (id) on delete cascade,
  ok boolean not null,
  created_at timestamptz not null default now(),
  unique (campaign, signup_id)
);
alter table public.reminder_sends enable row level security;
drop policy if exists "Admins read reminder sends" on public.reminder_sends;
create policy "Admins read reminder sends" on public.reminder_sends for select to authenticated using ((select public.is_admin()));
