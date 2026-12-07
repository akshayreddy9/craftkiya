import type { Metadata } from "next";
import Link from "next/link";
import { unsubscribe } from "@/app/reminders/unsubscribe/actions";

export const metadata: Metadata = { title: "Stop gifting reminders", robots: { index: false, follow: false } };

/**
 * Asks for one click instead of unsubscribing on page load, so mail scanners that open links can't
 * unsubscribe people by accident.
 */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string; status?: string }> }) {
  const { token = "", status } = await searchParams;
  return <main className="auth-page">
    <div className="eyebrow">Gifting reminders</div>
    {status === "done" ? <><h1 className="page-title">You’re unsubscribed.</h1><p>We won’t send you any more gifting reminders. If you change your mind, you can sign up again at the bottom of any page.</p><Link className="text-link" href="/">Back to Craftkiya</Link></>
      : status === "invalid" || (!status && !token) ? <><h1 className="page-title">That link isn’t complete.</h1><p>Please use the full link from the email, or write to us and we’ll remove you by hand.</p><Link className="text-link" href="/contact">Contact us</Link></>
      : status === "error" ? <><h1 className="page-title">Something went wrong.</h1><p>We couldn’t update your preferences just now. Please try again, or write to us and we’ll remove you by hand.</p><Link className="text-link" href="/contact">Contact us</Link></>
      : <><h1 className="page-title">Stop gifting reminders?</h1><p>You’ll no longer get emails from us before festivals and gifting dates. Order emails are not affected.</p><form action={unsubscribe}><input type="hidden" name="token" value={token} /><button className="button" type="submit">Yes, unsubscribe me</button></form></>}
  </main>;
}
