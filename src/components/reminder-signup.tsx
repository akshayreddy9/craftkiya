"use client";

import Link from "next/link";
import { useActionState } from "react";
import { joinReminders, type ReminderState } from "@/app/reminders/actions";
import { reminderConsentText } from "@/lib/reminders";

const initial: ReminderState = { status: "idle", message: "" };

/** Footer opt-in for festival and gifting-date reminders (audit CK-46). Consent is a separate, unticked box. */
export function ReminderSignup() {
  const [state, action, pending] = useActionState(joinReminders, initial);
  if (state.status === "done") return <div className="reminder-signup"><h2 className="footer-heading">Gifting reminders</h2><p className="reminder-done" role="status">{state.message}</p></div>;
  return <form className="reminder-signup" action={action} aria-describedby="reminder-note">
    <h2 className="footer-heading">Gifting reminders</h2>
    <p id="reminder-note" className="reminder-note">A short note before Valentine’s, Mother’s Day, Raksha Bandhan and Diwali, in time to order. Nothing else.</p>
    <div className="reminder-fields">
      <label className="visually-hidden" htmlFor="reminder-email">Email address</label>
      <input id="reminder-email" name="email" type="email" autoComplete="email" placeholder="Email address" maxLength={254} />
      <label className="visually-hidden" htmlFor="reminder-phone">WhatsApp number</label>
      <input id="reminder-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="or WhatsApp number" maxLength={16} pattern="[+0-9 ()-]{10,16}" />
      <input className="visually-hidden" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
    </div>
    <label className="reminder-consent"><input type="checkbox" name="consent" required /> <span>{reminderConsentText} See our <Link href="/policies/privacy">privacy policy</Link>.</span></label>
    <button className="button button-small" type="submit" disabled={pending}>{pending ? "Saving…" : "Remind me"}</button>
    {state.status === "error" && <p className="reminder-error" role="alert">{state.message}</p>}
  </form>;
}
