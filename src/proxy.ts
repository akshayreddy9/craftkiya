import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hardenAuthCookie } from "@/lib/supabase/cookies";
import { getSupabaseConfig } from "@/lib/supabase/env";

export async function proxy(request: NextRequest) {
  const config = getSupabaseConfig();
  if (!config) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, hardenAuthCookie(options)));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  if (!user) return redirectWithCookies(`/login?next=${encodeURIComponent(path)}`, request, response);

  if (path.startsWith("/studio")) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "admin") return redirectWithCookies("/account", request, response);
    // The studio needs a second factor: a session signed in with the password alone is sent to verify (or set up) TOTP.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") return redirectWithCookies(`/mfa?next=${encodeURIComponent(path)}`, request, response);
  }
  return response;
}

function redirectWithCookies(path: string, request: NextRequest, source: NextResponse) {
  const redirectResponse = NextResponse.redirect(new URL(path, request.url));
  source.cookies.getAll().forEach(({ name, value, ...options }) => redirectResponse.cookies.set(name, value, options));
  return redirectResponse;
}

export const config = { matcher: ["/account/:path*", "/studio/:path*", "/checkout/:path*", "/mfa"] };
