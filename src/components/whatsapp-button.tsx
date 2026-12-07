"use client";

import { usePathname } from "next/navigation";
import { WhatsAppIcon } from "@/components/brand-icons";

/** Pages where the floating button would cover form fields or admin tools (audit CK-66). */
const hiddenOn = ["/checkout", "/studio", "/login", "/mfa"];

/** Floating "Chat on WhatsApp" button. Sits above the mobile Add-to-cart bar and clear of the iPhone home bar. */
export function WhatsAppButton({ href }: { href: string }) {
  const pathname = usePathname() || "/";
  if (hiddenOn.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null;
  return <a className="whatsapp-float" href={href} target="_blank" rel="noreferrer" aria-label="Chat with Craftkiya on WhatsApp">
    <WhatsAppIcon size={28} />
    <span className="whatsapp-float-label">Chat with us</span>
  </a>;
}
