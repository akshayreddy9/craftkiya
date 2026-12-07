import type { Metadata } from "next";
import { markUnsubscribed, sendReminderCampaign } from "@/app/studio/reminders/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { requireAdmin } from "@/lib/auth";
import { isEmailConfigured } from "@/lib/email";
import { landingPages } from "@/lib/landing-pages";

export const metadata: Metadata = { title: "Reminders" };

const messages: Record<string, [string, boolean?]> = {
  unsubscribed: ["Marked as unsubscribed. They won’t get reminders any more."],
  invalid: ["Fill in a campaign name, a subject, a message of at least a sentence, and choose a page.", true],
  "no-email": ["Email isn’t configured, so reminders can’t be sent yet.", true],
  "no-server-key": ["The server key (SUPABASE_SECRET_KEY) isn’t set, so sign-ups can’t be read.", true],
  "not-ready": ["Reminders aren’t set up yet. Apply the Batch 5 and Batch 6 database migrations.", true],
};

type Signup = { id: string; email: string | null; phone: string | null; channels: string[]; consented_at: string; unsubscribed_at: string | null };

/** Gifting-reminder sign-ups and sending (audit CK-46). */
export default async function StudioRemindersPage({ searchParams }: { searchParams: Promise<{ message?: string; count?: string; left?: string; campaign?: string }> }) {
  const { message, count, left, campaign } = await searchParams;
  const { supabase } = await requireAdmin("/studio/reminders");
  const [{ data, error }, { data: sends }] = await Promise.all([
    supabase.from("marketing_signups").select("id,email,phone,channels,consented_at,unsubscribed_at").order("created_at", { ascending: false }).limit(5000),
    supabase.from("reminder_sends").select("campaign,ok,created_at").order("created_at", { ascending: false }).limit(5000),
  ]);
  const signups = (data || []) as Signup[];
  const active = signups.filter((row) => !row.unsubscribed_at);
  const byEmail = active.filter((row) => row.email && row.channels.includes("email")).length;
  const whatsapp = active.filter((row) => row.phone && row.channels.includes("whatsapp"));
  const campaigns = Object.entries((sends || []).reduce<Record<string, { sent: number; failed: number; last: string }>>((acc, row) => {
    const entry = acc[row.campaign] || { sent: 0, failed: 0, last: row.created_at };
    if (row.ok) entry.sent += 1; else entry.failed += 1;
    acc[row.campaign] = entry;
    return acc;
  }, {}));
  const notice = message === "sent"
    ? [`Sent ${count || 0} reminder emails for “${campaign}”.${Number(left) > 0 ? ` ${left} still to go: press Send again with the same campaign name to continue.` : " Everyone on the list has it now."}`, false] as [string, boolean]
    : message ? messages[message] || ["That didn’t work. Please try again.", true] : null;
  const emailReady = isEmailConfigured();

  return <main className="studio-page">
    <div className="studio-heading"><div className="eyebrow">Growth</div><h1>Gifting reminders</h1><p>People who asked to hear from you before festivals and gifting dates. Only write when there’s a real date to order by.</p></div>
    {notice && <p className={`auth-message${notice[1] ? " auth-error" : ""}`} role="status">{notice[0]}</p>}
    {error ? <div className="empty-state">Reminders aren’t set up yet. Apply the Batch 5 database migration to start collecting sign-ups.</div> : <>
      <div className="studio-stats">
        <div className="studio-stat"><strong>{active.length}</strong><span>Signed up</span></div>
        <div className="studio-stat"><strong>{byEmail}</strong><span>By email</span></div>
        <div className="studio-stat"><strong>{whatsapp.length}</strong><span>By WhatsApp</span></div>
        <div className="studio-stat"><strong>{signups.length - active.length}</strong><span>Unsubscribed</span></div>
      </div>

      <section className="studio-panel">
        <h2>Send an email reminder</h2>
        <p className="muted">Goes to everyone signed up by email who hasn’t had this campaign yet, 150 at a time. Each email has an unsubscribe link.</p>
        <form action={sendReminderCampaign} className="studio-form">
          <div className="field"><label htmlFor="rm-campaign">Campaign name <span>(e.g. valentines-2027; reuse it to continue a send)</span></label><input id="rm-campaign" name="campaign" required minLength={2} maxLength={80} pattern="[A-Za-z0-9 -]+" /></div>
          <div className="field"><label htmlFor="rm-subject">Subject</label><input id="rm-subject" name="subject" required minLength={3} maxLength={120} placeholder="Order by 26 January for Valentine’s Day" /></div>
          <div className="field"><label htmlFor="rm-message">Message <span>(plain text; leave a blank line between paragraphs)</span></label><textarea id="rm-message" name="message" required minLength={10} maxLength={2000} rows={6} /></div>
          <div className="field-grid"><div className="field"><label htmlFor="rm-page">Button goes to</label><select id="rm-page" name="page" defaultValue="/gifts"><option value="/gifts">Gift ideas</option>{landingPages.map((page) => <option key={`${page.section}/${page.slug}`} value={`/${page.section}/${page.slug}`}>{page.h1}</option>)}</select></div>
            <div className="field"><label htmlFor="rm-label">Button text</label><input id="rm-label" name="linkLabel" maxLength={40} placeholder="See gift ideas" /></div></div>
          <ConfirmButton className="button" disabled={!emailReady || byEmail === 0} message="Send this reminder to everyone signed up by email? It can’t be recalled.">Send reminder</ConfirmButton>
          {!emailReady && <p className="muted">Email isn’t configured yet.</p>}
        </form>
      </section>

      {campaigns.length > 0 && <section className="studio-panel"><h2>Sent so far</h2><table className="studio-table"><thead><tr><th>Campaign</th><th>Sent</th><th>Failed</th><th>Last sent</th></tr></thead><tbody>{campaigns.map(([name, entry]) => <tr key={name}><td>{name}</td><td>{entry.sent}</td><td>{entry.failed}</td><td>{new Date(entry.last).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td></tr>)}</tbody></table></section>}

      <section className="studio-panel">
        <h2>WhatsApp sign-ups</h2>
        <p className="muted">WhatsApp reminders are sent by hand or as a broadcast list in WhatsApp Business. Broadcasts only reach people who have saved your number. If someone replies STOP, mark them unsubscribed.</p>
        <p><a className="text-link" href="/studio/export?type=signups" download>Download all sign-ups (CSV)</a></p>
        {whatsapp.length > 0 && <ul className="reminder-list">{whatsapp.slice(0, 100).map((row) => <li key={row.id}><a className="text-link" href={`https://wa.me/${(row.phone || "").replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{row.phone}</a> · since {new Date(row.consented_at).toLocaleDateString("en-IN")} <form action={markUnsubscribed}><input type="hidden" name="id" value={row.id} /><ConfirmButton className="text-link danger" message={`Stop reminders for ${row.phone}?`}>Unsubscribe</ConfirmButton></form></li>)}</ul>}
      </section>
    </>}
  </main>;
}
