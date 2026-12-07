# Security set-up and checks

This covers Batch 1 of the Craftkiya audit (security hardening). The code changes are on branch
`batch1/security-hardening`. Some steps can only be done in the Supabase, Vercel or GitHub dashboards, and they are
listed here in the order to do them.

## What changed in the code

| Audit item | Change |
|---|---|
| CK-04, S-1–S-6 | Security headers on every response (`next.config.ts`): X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS with `includeSubDomains; preload`, COOP. `X-Powered-By` removed. A minimal CSP is **enforced** (no framing, no plugins, no `<base>` hijack, https only). The full allow-list CSP runs **report-only**, and reports go to `/api/csp-report` (search Vercel logs for `csp-violation`). |
| S-7 | `/.well-known/security.txt` |
| CK-24 | Auth cookies are now `HttpOnly`, `Secure` (in production), `SameSite=Lax`, and last at most 30 days instead of 400 (`src/lib/supabase/cookies.ts`). To make this possible, photo uploads now use server-issued signed upload URLs (`src/app/uploads/actions.ts`), so the browser never needs the session. |
| CK-25 | The studio requires a second factor (TOTP authenticator app). The proxy, `requireAdmin()` and every studio Server Action check for an `aal2` session. Set-up and verification happen at `/mfa`. Migration `202612080002_admin_requires_mfa.sql` also makes the database's `is_admin()` require `aal2`. |
| CK-26 | Changing the password asks for the current password, and other devices are signed out afterwards. |
| CK-60 | Rate limits on sign-in, sign-up, email codes, password reset, password change and MFA codes (`src/lib/rate-limit.ts`, migration `202612080001_rate_limits.sql`). They're server-only, IPs and emails are stored as hashes, and they fail open if the database is unreachable. |
| CK-61 | Next.js 16.4.3 → 16.5.1 and nodemailer 6 → 10 (both had published advisories). `npm audit` reports 0 vulnerabilities. Dependabot (`.github/dependabot.yml`) and CI (`.github/workflows/ci.yml`: lint, types, build, `npm audit --audit-level=high`). |
| CK-59, NT-5, NT-6 | `scripts/security/rls-check.mjs`: a cross-account test using two customer test accounts. |
| S-12 | Already handled: `place_order` only accepts active options of active products. No change needed. |

## Deploy order (important)

1. ~~Supabase → Authentication → Multi-Factor: check that TOTP is enabled.~~ ✅ Confirmed enabled (7 Dec 2026).
2. ~~Supabase → SQL Editor: run `supabase/migrations/202612080001_rate_limits.sql`.~~ ✅ Applied to the live project (7 Dec 2026). It's safe to run again.
3. Check that `SUPABASE_SECRET_KEY` is set in Vercel (Production). The rate limiter uses it. Without it, the limiter is skipped.
4. Deploy the branch.
5. **Right away**, sign in as the owner and open `/studio`. You'll be sent to `/mfa`. Scan the QR code with an authenticator app and enter the code.
   *Do this straight after deploying: until an authenticator is set up, anyone holding the admin password could set one up first.*
6. **Supabase → SQL Editor**: run `supabase/migrations/202612080002_admin_requires_mfa.sql`.
7. Sign out, sign in again, and check that `/studio` asks for the code and then works, including saving a setting.

**Lost phone:** Supabase → Authentication → Users → owner → delete the MFA factor, then sign in and set up a new one.

## Dashboard-only steps (no code)

- [ ] **Change the admin password.** It was shared in a chat during the audit. Also rotate any Supabase secret key that was ever pasted into a chat (see HANDOFF.md).
- [ ] Supabase → Authentication → **Sessions**: set an inactivity timeout (7 days) and a time-box (30 days). **Needs the Pro plan**: the API refused it on the current free plan. Until then, the app's own 30-day cookie limit applies.
- [ ] Supabase → Authentication → **Rate limits**: review the built-in email and OTP limits.
- [x] Supabase Auth: **re-authentication for password changes** turned on, **minimum password length 8**, and **"password changed" / "2FA added or removed" emails** turned on (7 Dec 2026).
- [ ] **Backups (CK-62): none exist today.** The free plan keeps no downloadable daily backups, and point-in-time recovery is off. Either upgrade to Pro (daily backups, 7 days kept), or run a weekly `supabase db dump` and keep the files somewhere safe. Then do one restore test into a new project.
- [ ] GitHub → repository → Settings → **Code security**: turn on Dependabot alerts, secret scanning and push protection.
- [ ] After a week with no unexpected `csp-violation` lines in the Vercel logs, **including one test payment**, rename `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `next.config.ts` (merging it with the enforced policy).
- [ ] When ready, submit the domain at https://hstspreload.org (the header already allows it). Only do this if every subdomain is served over https.

## Tests to run after deploying (audit NT-5 to NT-9)

| Test | How | Expected |
|---|---|---|
| NT-5 Customer can't open the studio | Sign in as a normal customer and open `/studio` and `/studio/catalog` | Sent to `/account` |
| NT-5b Password-only admin can't open the studio | Sign in as admin, skip the code, and open `/studio` | Sent to `/mfa` |
| NT-6 Cross-account data | `node scripts/security/rls-check.mjs` (see the comment at the top) | "All checks passed." |
| NT-7 Rate limits | Enter a wrong password 7 times in a row | From the 7th try: "Too many attempts just now…" |
| NT-8 Sign-out | Sign in on two browsers, change the password on one | The other is signed out within an hour (when its access token expires) |
| NT-9 Inactive options | Covered by `place_order` (server rejects them) | "One of the options in your bag is no longer available" |
| Headers | https://securityheaders.com and https://observatory.mozilla.org on `/`, `/login`, `/checkout` | Grade A or better (A+ once the full CSP is enforced) |
| Photo upload | Place a test order with a photo, and use "upload later" from the account page | The photo appears in the studio |
