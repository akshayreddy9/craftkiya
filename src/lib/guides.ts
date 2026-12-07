/**
 * Buying guides (audit CK-58). Every statement here matches the shop's own policies and FAQs:
 * no invented statistics, prices of other shops or customer stories. Add new guides at the top.
 */
export type Guide = {
  slug: string;
  title: string;
  metaTitle: string;
  description: string;
  published: string;
  updated: string;
  image: string;
  imageAlt: string;
  /** Product the guide recommends at the end. */
  productSlug: string;
  intro: string;
  sections: { heading: string; paragraphs: string[]; list?: string[] }[];
};

export const guides: Guide[] = [
  {
    slug: "what-photo-works-best-for-string-art",
    title: "What photo works best for a string art portrait?",
    metaTitle: "Best Photo for a String Art Portrait",
    description: "How to choose a photo for a handmade string-art portrait: light, angle, resolution and what to avoid, plus how to send the original from your phone.",
    published: "2026-12-10",
    updated: "2026-12-10",
    image: "/art/portrait-studio-smile.jpg",
    imageAlt: "A hand-threaded string-art portrait of a smiling woman, made from a clear, well-lit photo",
    productSlug: "single-face-string-art-portrait",
    intro: "A string-art portrait draws a face with nothing but straight lines of black thread stretched between pins. That makes the photo you choose more important than for almost any other kind of custom gift. Here is what our artist looks for, and what quietly makes a portrait less like the person you love.",
    sections: [
      {
        heading: "Why the photo matters so much",
        paragraphs: [
          "Our artist first maps your photograph into a digital thread pattern, then winds one continuous thread around a ring of pins by hand. Every shade in the finished piece comes from how densely the thread crosses in that area. Strong, even light gives the pattern clear darks and lights to work with; flat or patchy light gives it very little.",
          "You will always see a digital preview before anything is made, so you can judge the likeness yourself. Starting with a good photo simply means your first preview is already close.",
        ],
      },
      {
        heading: "What works well",
        paragraphs: ["The portraits that come out best share a few things:"],
        list: [
          "The face looks towards the camera, with both eyes visible.",
          "Bright, even light, ideally daylight from a window or outdoors in the shade.",
          "The face fills a good part of the frame. On your phone screen, each face should be at least as wide as your thumb.",
          "The original photo from your gallery, not a copy forwarded on WhatsApp or downloaded from social media, which are compressed.",
          "A natural expression. Smiles with visible teeth translate especially well into thread.",
        ],
      },
      {
        heading: "What to avoid",
        paragraphs: ["These don’t make a portrait impossible, but they cost detail:"],
        list: [
          "Heavy filters, beauty mode or stickers over the face.",
          "Sunglasses, caps that shade the eyes, or a strong shadow across one side of the face.",
          "Screenshots, or photos of a printed photograph.",
          "Group photos where each face is tiny. For couples and families, pick a photo where the people are close together.",
        ],
      },
      {
        heading: "Backgrounds and clothes",
        paragraphs: [
          "You don’t need a tidy background: the artist removes it, and the portrait shows the people on a plain ground inside the circle. Clothing matters less than faces, but very busy patterns near the face can distract, so mention in your notes if you would like them simplified.",
        ],
      },
      {
        heading: "Couples and family photos",
        paragraphs: [
          "For two or more people, choose a photo where the faces are at a similar distance from the camera and roughly the same size. Cheek-to-cheek or shoulder-to-shoulder poses work better than one person standing far behind another. If you want someone left out, or two photos combined, write it in “Notes for the artist” when you order and we will show you the result in the preview.",
        ],
      },
      {
        heading: "How to send the best version",
        paragraphs: [
          "Upload straight from your phone’s photo gallery on the product page or at checkout; JPG, PNG and HEIC files up to 12 MB are accepted. If the photo is small, the site will warn you, and you can still go ahead. Not sure? Upload two options and tell us which you prefer in the notes, or ask us on WhatsApp before you order.",
          "Your photo is stored in a private folder that only you and the studio can open, and it is never published without your written permission.",
        ],
      },
    ],
  },
  {
    slug: "how-long-does-a-string-art-portrait-take",
    title: "How long does a custom string art portrait take?",
    metaTitle: "How Long a String Art Portrait Takes",
    description: "From photo to delivery: the preview, approval, threading and shipping times for a handmade string-art portrait, and how to plan for a birthday or anniversary.",
    published: "2026-12-10",
    updated: "2026-12-10",
    image: "/art/craftkiya-easel-portrait.jpg",
    imageAlt: "A finished Craftkiya string-art portrait on a wooden easel, ready to be packed",
    productSlug: "double-face-string-art-portrait",
    intro: "A handmade portrait can’t be printed overnight, and we would rather tell you the real timeline than promise a date we can’t keep. Here is each step, how long it usually takes, and how to plan around a birthday, anniversary or festival.",
    sections: [
      {
        heading: "The four stages",
        paragraphs: ["Every order goes through the same stages, which you can follow in your account:"],
        list: [
          "Digital preview: usually ready within 2–3 working days of your order and photo.",
          "Your approval: as quick as you like. Nothing is made until you approve, and you can ask for changes first.",
          "Making: threading and framing take around 5–7 working days after approval.",
          "Delivery: insured courier delivery anywhere in India, usually 2–6 days depending on your pincode.",
        ],
      },
      {
        heading: "Adding it up",
        paragraphs: [
          "From order to doorstep, most portraits arrive in about 10–16 working days. The biggest variable is usually the approval step: if you reply to your preview the same day, you save time; if you ask for a change, allow a day or two for a new preview.",
          "Orders where the photo is uploaded later (“buy now, customize later”) start their timeline when the photo arrives.",
        ],
      },
      {
        heading: "Planning for a date",
        paragraphs: [
          "For a birthday, anniversary or festival, order three weeks ahead if you can. Add the date to your notes so the studio can see it, and approve your preview promptly. For seasonal gifts we publish an order-by date on the gift page, for example 26 January for Valentine’s Day.",
          "Already short of time? Message us on WhatsApp before ordering. We will tell you honestly whether your date is possible for your pincode rather than take an order we can’t deliver in time.",
        ],
      },
      {
        heading: "Why it can’t be faster",
        paragraphs: [
          "Every portrait is made by hand: pins placed into the frame and thread wound line by line by an artisan, with no printers or machines. The preview step also takes a little time, because it is where the likeness is decided. We think a few extra days are worth a portrait that really looks like them.",
        ],
      },
      {
        heading: "Tracking your order",
        paragraphs: [
          "Sign in to your account to see which stage your portrait is at. You will get an email when your preview is ready, and another with tracking details when it ships.",
        ],
      },
    ],
  },
  {
    slug: "how-to-care-for-string-art",
    title: "How to hang and care for a string art portrait",
    metaTitle: "How to Hang and Care for String Art",
    description: "Simple care for handmade thread art: where to hang it, how to dust it, what to avoid, and what to do if it arrives damaged.",
    published: "2026-12-10",
    updated: "2026-12-10",
    image: "/art/portrait-family-3.jpg",
    imageAlt: "A hand-threaded family string-art portrait hanging indoors",
    productSlug: "family-string-art-portrait",
    intro: "A string-art portrait is sturdier than it looks, but thread and wood still like a little care. These simple habits keep it looking the way it did when you unpacked it.",
    sections: [
      {
        heading: "Where to hang it",
        paragraphs: [
          "Hang it indoors, on a dry wall, out of direct sunlight. Strong sun over months can fade thread and dry out wood, and damp walls in the monsoon are hard on both. Above a sofa, bed or desk works well; the 24-inch (61 cm) circle is sized to be the centrepiece of a wall.",
          "Avoid hanging it right above a stove, a bathroom door or an air-conditioner outlet, where steam, grease or a constant draught reach it.",
        ],
      },
      {
        heading: "Dusting",
        paragraphs: [
          "Every few weeks, dust it gently with a soft, dry paintbrush or make-up brush, working along the threads. A hair dryer on the cool setting, held at arm’s length, also lifts dust well. Never use a wet cloth, sprays or cleaning products on the thread.",
        ],
      },
      {
        heading: "What to avoid",
        paragraphs: [],
        list: [
          "Pulling or hooking the thread: it is wound under tension, and a snag can loosen the lines around it.",
          "Getting it wet. If it does get splashed, let it dry naturally, flat and away from heat.",
          "Leaning heavy things against the front.",
          "Letting small children or pets play with the threads.",
        ],
      },
      {
        heading: "Moving house",
        paragraphs: [
          "Keep the original box if you can. Otherwise, cover the front with a sheet of card (not cling film directly on the thread), wrap the whole piece in bubble wrap and carry it flat.",
        ],
      },
      {
        heading: "If it arrives damaged",
        paragraphs: [
          "Every delivery is insured. If your portrait arrives damaged, or differs from the preview you approved, tell us within 48 hours of delivery with a photo of the piece and the packaging, and we will repair or remake it.",
        ],
      },
    ],
  },
];

export const getGuide = (slug: string) => guides.find((guide) => guide.slug === slug) || null;

/** Rough reading time at 200 words a minute. */
export function readingMinutes(guide: Guide) {
  const words = [guide.intro, ...guide.sections.flatMap((section) => [...section.paragraphs, ...(section.list || [])])].join(" ").split(/\s+/).length;
  return Math.max(2, Math.round(words / 200));
}
