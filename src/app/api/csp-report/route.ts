import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Receives Content-Security-Policy-Report-Only violations and writes a one-line summary to the server log
 * (Vercel → Logs, search "csp-violation"). Nothing is stored. Oversized or malformed bodies are ignored.
 */
export async function POST(request: NextRequest) {
  const text = (await request.text().catch(() => "")).slice(0, 8000);
  try {
    const body = JSON.parse(text) as { "csp-report"?: Record<string, unknown> } | Array<{ body?: Record<string, unknown> }>;
    const reports = Array.isArray(body) ? body.map((item) => item.body || {}) : [body["csp-report"] || {}];
    for (const report of reports.slice(0, 10)) {
      const pick = (...keys: string[]) => keys.map((key) => report[key]).find((value) => typeof value === "string") as string | undefined;
      const page = (pick("document-uri", "documentURL") || "").split("?")[0];
      const directive = pick("effective-directive", "effectiveDirective", "violated-directive");
      const blocked = (pick("blocked-uri", "blockedURL") || "").split("?")[0];
      console.warn(`csp-violation directive=${directive} blocked=${blocked} page=${page}`.slice(0, 500));
    }
  } catch {
    // Not a CSP report: ignore.
  }
  return new NextResponse(null, { status: 204 });
}
