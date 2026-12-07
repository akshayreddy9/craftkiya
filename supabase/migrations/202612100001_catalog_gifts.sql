-- Batch 3: catalog clean-up, honest pricing, gift options (audit CK-12, CK-27, CK-52). Safe to run more than once.

-- 1. Options can be archived: hidden from the shop and tucked away in the Studio, but kept for old orders.
alter table public.product_variants add column if not exists archived_at timestamptz;

-- Archive the legacy options that contradict the "24-inch circle" product (inactive 8x8 / 10x10 and old frames).
update public.product_variants
set archived_at = now()
where archived_at is null and not is_active;

-- 2. Honest pricing (CK-12): drop the computed "was" prices (price / 0.7). Set a real former price in the Studio if there is one.
--    Review before running: this removes the strike-through on the live site.
update public.product_variants
set compare_at_price_inr = null
where compare_at_price_inr is not null
  and abs(compare_at_price_inr - round(price_inr / 0.7)) <= 2;

-- 3. Gift options chosen at checkout (CK-52): {"hidePrices": true, "giftWrap": true}. Written by the server, read by the Studio.
alter table public.orders add column if not exists gift_options jsonb not null default '{}'::jsonb;
