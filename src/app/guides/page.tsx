import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { guides, readingMinutes } from "@/lib/guides";
import { absoluteUrl, jsonLd } from "@/lib/site";

export const metadata: Metadata = {
  title: "String Art Guides: Photos, Timing and Care",
  description: "Practical guides from the Craftkiya studio: choosing the best photo for string art, how long a handmade portrait takes, and how to hang and care for it.",
  alternates: { canonical: "/guides" },
};

export default function GuidesPage() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": absoluteUrl("/guides"), name: "Craftkiya guides", url: absoluteUrl("/guides"), isPartOf: { "@id": absoluteUrl("/#website") } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") }, { "@type": "ListItem", position: 2, name: "Guides", item: absoluteUrl("/guides") }] },
    ],
  };
  return <main className="product-page"><script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} /><div className="wrap">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link> / <span aria-current="page">Guides</span></nav>
    <div className="section-heading"><div><div className="eyebrow">From the studio</div><h1 className="page-title">String art guides</h1></div><p>Straight answers about photos, timing and care, from the people who thread the portraits.</p></div>
    <div className="gift-grid">{guides.map((guide, index) => <Link className="gift-card" href={`/guides/${guide.slug}`} key={guide.slug}>
      <div className="gift-card-image"><Image src={guide.image} alt={guide.imageAlt} fill sizes="(max-width: 680px) 100vw, 33vw" priority={index === 0} /></div>
      <span>{readingMinutes(guide)} min read</span><h2 className="gift-card-title">{guide.title}</h2><p>{guide.description}</p>
    </Link>)}</div>
  </div></main>;
}
