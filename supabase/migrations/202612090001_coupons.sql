-- Batch 2: coupon codes (audit CK-40). Safe to run more than once.
-- The discount is always worked out in the database from the code the customer typed, never taken from the browser.

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description text,
  kind text not null check (kind in ('percent', 'flat')),
  value integer not null check (value > 0),
  min_subtotal integer not null default 0 check (min_subtotal >= 0),
  max_discount integer check (max_discount is null or max_discount > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  per_customer_limit integer not null default 1 check (per_customer_limit > 0),
  uses integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint coupons_percent_range check (kind <> 'percent' or value <= 90)
);
create unique index if not exists coupons_code_idx on public.coupons (code);

alter table public.coupons enable row level security;
drop policy if exists "Admins manage coupons" on public.coupons;
create policy "Admins manage coupons" on public.coupons for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
-- Customers never read the table; they only learn whether the code they typed works.

alter table public.orders
  add column if not exists coupon_code text,
  add column if not exists discount_amount integer not null default 0 check (discount_amount >= 0);

-- Works out the discount for one customer and subtotal. Raises coupon_* errors the app turns into messages.
create or replace function public.coupon_discount(p_code text, p_uid uuid, p_subtotal integer)
returns table (coupon_id uuid, code text, discount integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.coupons;
  v_used integer;
  v_amount integer;
begin
  select * into v from public.coupons c where c.code = upper(btrim(p_code));
  if not found or not v.is_active then
    raise exception 'coupon_invalid';
  end if;
  if (v.starts_at is not null and now() < v.starts_at) or (v.ends_at is not null and now() > v.ends_at) then
    raise exception 'coupon_expired';
  end if;
  if v.max_uses is not null and v.uses >= v.max_uses then
    raise exception 'coupon_used_up';
  end if;
  if p_subtotal < v.min_subtotal then
    raise exception 'coupon_minimum:%', v.min_subtotal;
  end if;
  select count(*) into v_used from public.orders o
  where o.user_id = p_uid and o.coupon_code = v.code and o.status <> 'cancelled';
  if v_used >= v.per_customer_limit then
    raise exception 'coupon_already_used';
  end if;

  v_amount := case when v.kind = 'percent' then (p_subtotal * v.value) / 100 else v.value end;
  if v.max_discount is not null then
    v_amount := least(v_amount, v.max_discount);
  end if;
  -- Online payments need at least ₹1 left to pay.
  v_amount := greatest(0, least(v_amount, p_subtotal - 1));
  return query select v.id, v.code, v_amount;
end;
$$;
revoke all on function public.coupon_discount(text, uuid, integer) from public, anon, authenticated;

-- Checkout preview: what the signed-in customer would save on these items. place_order checks again.
create or replace function public.preview_coupon(p_code text, p_variant_ids uuid[])
returns table (code text, discount integer, subtotal integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_subtotal integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if coalesce(array_length(p_variant_ids, 1), 0) not between 1 and 10 then
    raise exception 'invalid_items';
  end if;
  select coalesce(sum(v.price_inr), 0)::integer into v_subtotal
  from unnest(p_variant_ids) as ids(id)
  join public.product_variants v on v.id = ids.id
  join public.products p on p.id = v.product_id
  where v.is_active and p.is_active;
  return query select d.code, d.discount, v_subtotal from public.coupon_discount(p_code, v_uid, v_subtotal) d;
end;
$$;
revoke all on function public.preview_coupon(text, uuid[]) from public, anon;
grant execute on function public.preview_coupon(text, uuid[]) to authenticated;

-- place_order gains an optional coupon. The old five-argument version is replaced; calls without a coupon still work.
drop function if exists public.place_order(jsonb, jsonb, jsonb, text, uuid);
create or replace function public.place_order(
  p_items jsonb,
  p_contact jsonb,
  p_shipping jsonb,
  p_gift_note text,
  p_idempotency_key uuid,
  p_coupon_code text default null
)
returns table (order_id uuid, order_number text, total_amount integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_existing public.orders;
  v_new public.orders;
  v_item jsonb;
  v_qty integer;
  v_price integer;
  v_path text;
  v_subtotal integer := 0;
  v_coupon_id uuid;
  v_coupon_code text;
  v_discount integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_idempotency_key is null then
    raise exception 'invalid_request';
  end if;

  select * into v_existing from public.orders o where o.user_id = v_uid and o.idempotency_key = p_idempotency_key;
  if found then
    return query select v_existing.id, v_existing.order_number, v_existing.total_amount;
    return;
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 10 then
    raise exception 'invalid_items';
  end if;

  if coalesce(length(btrim(p_contact ->> 'name')), 0) not between 2 and 100
    or coalesce(p_contact ->> 'phone', '') !~ '^\+?[0-9]{10,13}$'
    or coalesce(length(btrim(p_shipping ->> 'line1')), 0) not between 3 and 200
    or coalesce(length(btrim(p_shipping ->> 'city')), 0) not between 2 and 80
    or coalesce(length(btrim(p_shipping ->> 'state')), 0) not between 2 and 80
    or coalesce(p_shipping ->> 'pincode', '') !~ '^[1-9][0-9]{5}$'
  then
    raise exception 'invalid_address';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'quantity', '') !~ '^[0-9]{1,2}$' or coalesce(v_item ->> 'variant_id', '') !~* '^[0-9a-f-]{36}$' then
      raise exception 'invalid_items';
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty not between 1 and 5 then
      raise exception 'invalid_items';
    end if;

    select v.price_inr into v_price
    from public.product_variants v
    join public.products p on p.id = v.product_id
    where v.id = (v_item ->> 'variant_id')::uuid and v.is_active and p.is_active;
    if not found then
      raise exception 'variant_unavailable';
    end if;

    -- The photo is optional ("customize later"), but if given it must be the caller's upload.
    v_path := nullif(v_item ->> 'reference_path', '');
    if v_path is not null and (
      split_part(v_path, '/', 1) <> v_uid::text
      or not exists (select 1 from storage.objects so where so.bucket_id = 'customer-reference-images' and so.name = v_path)
    ) then
      raise exception 'missing_reference_photo';
    end if;

    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  if nullif(btrim(coalesce(p_coupon_code, '')), '') is not null then
    select d.coupon_id, d.code, d.discount into v_coupon_id, v_coupon_code, v_discount
    from public.coupon_discount(p_coupon_code, v_uid, v_subtotal) d;
    -- Count the use now; the row lock also stops two orders racing past max_uses.
    update public.coupons c set uses = c.uses + 1
    where c.id = v_coupon_id and (c.max_uses is null or c.uses < c.max_uses);
    if not found then
      raise exception 'coupon_used_up';
    end if;
  end if;

  insert into public.orders (
    user_id, status, payment_status, total_amount, subtotal_amount, shipping_amount, discount_amount, coupon_code, shipping_address,
    contact_name, contact_email, contact_phone, gift_note, idempotency_key
  ) values (
    v_uid, 'pending_payment', 'pending', v_subtotal - v_discount, v_subtotal, 0, v_discount, v_coupon_code,
    jsonb_build_object(
      'line1', left(btrim(p_shipping ->> 'line1'), 200),
      'line2', left(btrim(coalesce(p_shipping ->> 'line2', '')), 200),
      'landmark', left(btrim(coalesce(p_shipping ->> 'landmark', '')), 120),
      'city', left(btrim(p_shipping ->> 'city'), 80),
      'state', left(btrim(p_shipping ->> 'state'), 80),
      'pincode', p_shipping ->> 'pincode',
      'country', 'IN'
    ),
    left(btrim(p_contact ->> 'name'), 100),
    (select u.email from auth.users u where u.id = v_uid),
    p_contact ->> 'phone',
    left(nullif(btrim(coalesce(p_gift_note, '')), ''), 500),
    p_idempotency_key
  )
  returning * into v_new;

  insert into public.order_items (
    order_id, product_variant_id, product_title, variant_snapshot, quantity, unit_price, custom_reference_image_path, custom_notes
  )
  select
    v_new.id, v.id, p.title,
    jsonb_build_object('product_slug', p.slug, 'dimension', v.dimension, 'frame_finish', v.frame_finish, 'string_density', v.string_density),
    (e.value ->> 'quantity')::integer, v.price_inr, nullif(e.value ->> 'reference_path', ''),
    left(nullif(btrim(coalesce(e.value ->> 'notes', '')), ''), 1000)
  from jsonb_array_elements(p_items) e
  join public.product_variants v on v.id = (e.value ->> 'variant_id')::uuid
  join public.products p on p.id = v.product_id;

  return query select v_new.id, v_new.order_number, v_new.total_amount;
end;
$$;
revoke all on function public.place_order(jsonb, jsonb, jsonb, text, uuid, text) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, jsonb, text, uuid, text) to authenticated;
