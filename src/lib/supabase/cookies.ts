import type { CookieOptions } from "@supabase/ssr";

/** Signed-in sessions last at most this long without activity (the refresh token keeps renewing it while in use). */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Hardens the auth cookies @supabase/ssr writes. The library defaults are script-readable, not Secure and
 * 400 days long. All Supabase calls that need the session now run on the server (photo uploads use signed
 * upload URLs), so the browser never needs to read these cookies.
 */
export function hardenAuthCookie(options: CookieOptions = {}): CookieOptions {
  const removing = options.maxAge === 0;
  return {
    ...options,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: options.path || "/",
    ...(removing ? {} : { maxAge: Math.min(options.maxAge ?? SESSION_MAX_AGE_SECONDS, SESSION_MAX_AGE_SECONDS) }),
  };
}
