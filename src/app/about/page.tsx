import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ProcessVideo } from "@/components/process-video";
import { guides } from "@/lib/guides";
import { formatPhone, getSettings, socialLinks } from "@/lib/settings";
import { getBanners } from "@/lib/storefront";
import { absoluteUrl, brand, jsonLd } from "@/lib/site";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "About Craftkiya: Handmade String Art in India",
  description: "Who makes Craftkiya string-art portraits, how each one is threaded by hand from your photo, and how to reach the studio. Made to order in India.",
  alternates: { canonical: "/about" },
};

export default async function AboutPage() {
  const [settings, { video }] = await Promise.all([getSettings(), getBanners()]);
  const socials = socialLinks(settings);
  const story = settings.artisanStory.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "AboutPage", "@id": absoluteUrl("/about"), name: `About ${brand.name}`, url: absoluteUrl("/about"), about: { "@id": absoluteUrl("/#organization") }, isPartOf: { "@id": absoluteUrl("/#website") } },
      ...(settings.artisanName ? [{ "@type": "Person", name: settings.artisanName, jobTitle: "String-art artisan", worksFor: { "@id": absoluteUrl("/#organization") }, url: absoluteUrl("/about") }] : []),
    ],
  };
  return <main className="about-page"><script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} /><div className="wrap guide-wrap">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link> / <span aria-current="page">About</span></nav>
    <div className="eyebrow">About the studio</div>
    <h1 className="page-title">{settings.artisanName ? `Made by hand by ${settings.artisanName}` : "A small studio that makes portraits by hand"}</h1>
    <div className="guide-hero"><Image src="/art/craftkiya-easel-portrait.jpg" alt="A finished Craftkiya string-art portrait on a wooden easel in the studio" fill sizes="(max-width: 760px) 100vw, 720px" priority /></div>
    {story.length > 0 ? story.map((paragraph) => <p className="about-text" key={paragraph.slice(0, 40)}>{paragraph}</p>)
      : <p className="about-text">{brand.name} is a small studio in India that turns photographs into string-art portraits. Every piece is made to order for one family, one couple or one person, and every line of thread is placed by hand.</p>}
    {settings.artisanNote && <p className="about-fact">{settings.artisanNote}</p>}

    <h2 className="about-h2">How every portrait is made</h2>
    <ol className="about-steps">
      <li><strong>Your photo becomes a pattern.</strong> Our artist maps your photograph into a digital thread pattern and shares it with you as a preview.</li>
      <li><strong>You approve it.</strong> Nothing is made until you say it feels right, and you can ask for changes first.</li>
      <li><strong>Pins, then thread.</strong> Pins are placed around a 24-inch (61 cm) circular frame and one continuous black thread is wound between them, line by line, until the faces appear. No printing, no machines.</li>
      <li><strong>Packed and insured.</strong> The finished portrait is framed, packed with care and sent by insured courier anywhere in India.</li>
    </ol>
    {video && <><h2 className="about-h2">Watch it being made</h2><ProcessVideo url={video.targetUrl as string} title={video.title || "How a Craftkiya portrait is threaded"} /></>}

    <h2 className="about-h2">Our promises</h2>
    <ul className="about-list"><li>A digital preview for your approval before anything is made.</li><li>Free insured delivery across India.</li><li>A repair or remake if it arrives damaged or differs from the preview you approved (tell us within 48 hours).</li><li>Your photo stays private and is never published without your written permission.</li></ul>

    <h2 className="about-h2">Find us</h2>
    <dl className="about-details">
      <div><dt>Business</dt><dd>{settings.legalName || brand.legalName}</dd></div>
      {settings.gstin && <div><dt>GSTIN</dt><dd>{settings.gstin}</dd></div>}
      {settings.address && <div><dt>Address</dt><dd>{settings.address}</dd></div>}
      <div><dt>Phone / WhatsApp</dt><dd>{formatPhone(settings.whatsapp)}</dd></div>
      {settings.email && <div><dt>Email</dt><dd><a href={`mailto:${settings.email}`}>{settings.email}</a></dd></div>}
      {settings.hours && <div><dt>Hours</dt><dd>{settings.hours}</dd></div>}
      {socials.length > 0 && <div><dt>Follow</dt><dd>{socials.map(([key, label, url], index) => <span key={key}>{index > 0 && " · "}<a href={url} target="_blank" rel="noreferrer">{label}</a></span>)}</dd></div>}
    </dl>
    <p className="inline-links">Read our <Link href={`/guides/${guides[0].slug}`}>photo guide</Link>, see <Link href="/#collection">the collection</Link>, or <Link href="/contact">contact the studio</Link>.</p>
  </div></main>;
}
