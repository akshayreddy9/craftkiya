import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hardenAuthCookie } from "@/lib/supabase/cookies";
import { getSupabaseConfig } from "@/lib/supabase/env";

export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase environment variables are not configured.");
  const cookieStore = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, hardenAuthCookie(options))); }
        catch { /* Cookie refresh is handled by the request proxy for server components. */ }
      },
    },
  });
}
