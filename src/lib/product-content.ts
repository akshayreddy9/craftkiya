import type { Faq } from "@/lib/storefront";

/** "24-inch circle" -> "24-inch circle (61 cm)". Leaves labels without an inch size unchanged. */
export function sizeLabel(dimension: string) {
  const match = dimension.match(/(\d+(?:\.\d+)?)\s*(?:-?\s*inch|in\b|″|")/i);
  if (!match || /\bcm\b/i.test(dimension)) return dimension;
  return `${dimension} (${Math.round(Number(match[1]) * 2.54)} cm)`;
}

/** Same figures as the shipping policy: preview 2–3 working days, making 5–7 after approval, transit 2–6. */
export const timelineLine = "Preview in 2–3 working days · delivered in about 10–16 days";

/** Shown next to the upload box (audit CK-42). */
export const photoGuide = {
  good: ["Face looking at the camera, eyes visible", "Bright, even light (daylight is best)", "The original photo from your gallery, not a WhatsApp forward", "Each face at least the width of a thumb on your screen"],
  avoid: ["Heavy filters, stickers or beauty mode", "Sunglasses or deep shadows across the face", "Screenshots or photos of printed photos", "Group shots where faces are tiny"],
};

/** Product-page questions (audit CK-42). Also emitted as FAQPage schema on each product page. */
export const productFaqs: Faq[] = [
  { question: "Which photo should I upload?", answer: "A clear, well-lit photo where the face looks towards the camera works best. Use the original from your phone’s gallery rather than a WhatsApp copy, which is compressed. Our artist removes the background, so it doesn’t need to be tidy." },
  { question: "Will I see it before it’s made?", answer: "Yes. We share a digital preview in your account within 2–3 working days. Nothing is threaded until you approve it, and you can ask for changes first." },
  { question: "How long will it take to arrive?", answer: "Around 2–3 working days for your preview, 5–7 working days to make it after you approve, then 2–6 days in transit. Need it by a date? Tell us in the notes or on WhatsApp before ordering." },
  { question: "Why 24 inches?", answer: "String art draws a face with thousands of straight lines of thread. At 24 inches (61 cm) there is room for the fine detail of eyes and smiles; much smaller and faces lose their likeness. It hangs comfortably above a sofa, bed or desk." },
  { question: "Can I order a bigger size or several pieces?", answer: "Yes. For larger sizes, matching sets or 10+ pieces (for example corporate gifts), message us on WhatsApp and we’ll quote you." },
  { question: "How do I care for it?", answer: "Hang it indoors away from direct sunlight and damp walls. Dust it gently with a soft dry brush or a hair dryer on the cool setting. Don’t pull or wet the thread." },
];
