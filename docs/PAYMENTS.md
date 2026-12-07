# Turning on online payments (Razorpay)

The code is ready: checkout creates a Razorpay order for the total the database worked out, including any coupon discount, and an order is marked paid in two independent ways:

- the browser callback, which the server verifies with HMAC;
- the webhook.

Both paths are idempotent. Until the keys below are set, checkout says "We'll send a secure payment link after review", and the studio uses **Mark paid (offline)**.

The Razorpay script only loads when the customer presses Pay, so pages stay fast (audit CK-63).

## 1. Razorpay dashboard

1. Finish KYC and activate the account. Test mode works without KYC.
2. **Settings → API Keys**: generate a key pair. Use test keys first: they start with `rzp_test_`.
3. **Settings → Webhooks → Add new webhook**:
   - URL: `https://craftkiya.com/api/webhooks/razorpay`
   - Secret: a long random string you make up. Keep a copy for step 2.
   - Events: `payment.captured` and `order.paid`.

## 2. Vercel environment variables (Production)

| Name | Value |
| --- | --- |
| `RAZORPAY_KEY_ID` | the key id (`rzp_test_…` or `rzp_live_…`) |
| `RAZORPAY_KEY_SECRET` | the key secret |
| `RAZORPAY_WEBHOOK_SECRET` | the webhook secret from step 1.3 |

`SUPABASE_SECRET_KEY` is already set. Payments also need it, because marking an order paid runs on the server.

Add them in the Vercel dashboard (Project → Settings → Environment Variables), or from this folder:

```powershell
npx vercel env add RAZORPAY_KEY_ID production
```

Then redeploy. Environment changes apply only to new deployments.

## 3. Test before going live

1. With test keys, place an order and pay with the Razorpay test UPI ID `success@razorpay`, or a test card.
2. Check that the order shows **Paid** in the Studio and in the customer's account, and that the "Order confirmed" email arrived.
3. In Razorpay → Webhooks, the delivery log should show `200` responses.
4. Swap in the live keys, redeploy, and make one small real payment. You can refund it from the Razorpay dashboard.

## Coupons

Create codes in **Studio → Coupons**. The database checks every rule again when the order is placed:

- dates;
- total uses and uses per customer;
- minimum order;
- maximum discount.

A coupon can never bring the amount to pay below ₹1. A use is counted when the order is placed, even if it is never paid.

Before using coupons, run `supabase/migrations/202612090001_coupons.sql` once (SQL editor).
