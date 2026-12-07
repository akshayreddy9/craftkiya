import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Rule = { limit: number; windowSeconds: number };

/** Limits per action. "ip" counts every attempt from one network; "pair" counts one network + one account. */
export const rateRules = {
  signin: { ip: { limit: 30, windowSeconds: 600 }, pair: { limit: 6, windowSeconds: 600 } },
  signup: { ip: { limit: 10, windowSeconds: 3600 } },
  code: { ip: { limit: 20, windowSeconds: 600 }, pair: { limit: 8, windowSeconds: 600 } },
  email: { ip: { limit: 6, windowSeconds: 600 }, pair: { limit: 3, windowSeconds: 600 } },
  password: { pair: { limit: 5, windowSeconds: 900 } },
  mfa: { pair: { limit: 6, windowSeconds: 600 } },
  coupon: { pair: { limit: 15, windowSeconds: 600 } },
  reminders: { ip: { limit: 5, windowSeconds: 3600 } },
} satisfies Record<string, { ip?: Rule; pair?: Rule }>;

const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);

async function clientIp() {
  const list = await headers();
  return list.get("x-real-ip") || list.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/**
 * Returns false when the caller is over the limit. IPs and emails are stored only as hashes.
 * If the server key isn't configured the check is skipped (Supabase Auth's own limits still apply).
 */
export async function withinRateLimit(action: keyof typeof rateRules, subject = "") {
  const admin = createSupabaseAdminClient();
  if (!admin) return true;
  const rules: { ip?: Rule; pair?: Rule } = rateRules[action];
  const ip = await clientIp();
  const checks: [string, Rule][] = [];
  if (rules.ip) checks.push([`${action}:ip:${hash(ip)}`, rules.ip]);
  if (rules.pair) checks.push([`${action}:pair:${hash(`${ip}|${subject.toLowerCase()}`)}`, rules.pair]);
  for (const [key, rule] of checks) {
    const { data, error } = await admin.rpc("hit_rate_limit", { p_key: key, p_limit: rule.limit, p_window_seconds: rule.windowSeconds });
    // Fail open on database errors: a broken limiter must not lock real customers out.
    if (!error && data === false) return false;
  }
  return true;
}
