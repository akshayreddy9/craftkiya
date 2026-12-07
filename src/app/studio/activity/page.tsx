import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Activity" };
export const dynamic = "force-dynamic";

type Entry = { id: number; actor_id: string | null; table_name: string; row_id: string | null; action: string; changes: Record<string, unknown>; created_at: string };

const tableNames: Record<string, string> = { orders: "Order", order_items: "Order item", products: "Product", product_variants: "Size / price", coupons: "Coupon", site_settings: "Site settings", site_banners: "Banner", faqs: "FAQ", reviews: "Review", marketing_signups: "Reminder sign-up" };

/** What changed, in a line: "status: confirmed → draft_prepared; price_inr: 4999 → 5499". */
function describe(entry: Entry) {
  if (entry.action !== "update") {
    const changes = entry.changes as Record<string, unknown>;
    const label = changes.order_number || changes.title || changes.code || changes.question || changes.slug || entry.row_id;
    return `${entry.action === "insert" ? "Added" : "Deleted"} ${String(label ?? "")}`.trim();
  }
  return Object.entries(entry.changes).slice(0, 6).map(([key, value]) => {
    const change = value as { from?: unknown; to?: unknown };
    const show = (part: unknown) => { const text = typeof part === "object" && part !== null ? JSON.stringify(part) : String(part ?? "—"); return text.length > 60 ? `${text.slice(0, 57)}…` : text; };
    return `${key}: ${show(change.from)} → ${show(change.to)}`;
  }).join("; ");
}

/** Audit log of Studio changes (audit CK-30), written by database triggers. Read-only. */
export default async function StudioActivityPage() {
  const { supabase } = await requireAdmin("/studio/activity");
  const { data, error } = await supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200);
  const entries = (data || []) as Entry[];
  const actorIds = [...new Set(entries.map((entry) => entry.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id,email").in("id", actorIds) : { data: [] };
  const emailOf = new Map((actors || []).map((actor) => [actor.id as string, actor.email as string]));

  return <main className="studio-page">
    <div className="studio-heading"><div className="eyebrow">The maker’s desk</div><h1>Activity log</h1><p>Every change made in the Studio: who, when and what. Entries can’t be edited or deleted.</p></div>
    {error ? <div className="empty-state">The activity log isn’t set up yet. Apply the Batch 5 database migration to start recording changes.</div> : entries.length ? <table className="studio-table">
      <thead><tr><th>When</th><th>Who</th><th>What</th><th>Change</th></tr></thead>
      <tbody>{entries.map((entry) => <tr key={entry.id}>
        <td>{new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
        <td>{(entry.actor_id && emailOf.get(entry.actor_id)) || "—"}</td>
        <td>{tableNames[entry.table_name] || entry.table_name}</td>
        <td className="audit-change">{describe(entry)}</td>
      </tr>)}</tbody>
    </table> : <div className="empty-state">No changes recorded yet.</div>}
  </main>;
}
