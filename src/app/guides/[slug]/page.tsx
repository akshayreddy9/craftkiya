import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct } from "@/lib/catalog";
import { getGuide, guides, readingMinutes } from "@/lib/guides";
import { getSettings } from "@/lib/settings";
import { absoluteImage, absoluteUrl, brand, jsonLd, money } from "@/lib/site";

export const revalidate = 300;
type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return guides.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const guide = getGuide((await params).slug);
  if (!guide) return { title: "Guide not found", robots: { index: false } };
  return {
    title: guide.metaTitle,
    description: guide.description,
    alternates: { canonical: `/guides/${guide.slug}` },
    openGraph: { type: "article", title: guide.title, description: guide.description, url: `/guides/${guide.slug}`, images: [{ url: guide.image, alt: guide.imageAlt }], publishedTime: guide.published, modifiedTime: guide.updated },
  };
}

const longDate = (value: string) => new Date(`${value}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export default async function GuidePage({ params }: Params) {
  const guide = getGuide((await params).slug);
  if (!guide) notFound();
  const [settings, product] = await Promise.all([getSettings(), getProduct(guide.productSlug)]);
  // Article schema with a real author: the named artisan once set in Studio → Site settings, otherwise the studio.
  const author = settings.artisanName ? { "@type": "Person", name: settings.artisanName, url: absoluteUrl("/about") } : { "@id": absoluteUrl("/#organization") };
  const url = absoluteUrl(`/guides/${guide.slug}`);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", "@id": `${url}#article`, headline: guide.title, description: guide.description, image: absoluteImage(guide.image), datePublished: guide.published, dateModified: guide.updated, author, publisher: { "@id": absoluteUrl("/#organization") }, mainEntityOfPage: url, inLanguage: "en-IN" },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") }, { "@type": "ListItem", position: 2, name: "Guides", item: absoluteUrl("/guides") }, { "@type": "ListItem", position: 3, name: guide.title, item: url }] },
    ],
  };
  const others = guides.filter((item) => item.slug !== guide.slug);
  return <main className="guide-page"><script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} /><div className="wrap guide-wrap">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link> / <Link href="/guides">Guides</Link> / <span aria-current="page">{guide.title}</span></nav>
    <article>
      <header className="guide-head"><div className="eyebrow">Guide</div><h1 className="page-title">{guide.title}</h1>
        <p className="guide-meta">By {settings.artisanName ? <Link href="/about">{settings.artisanName}</Link> : <Link href="/about">the {brand.name} studio</Link>} · Updated {longDate(guide.updated)} · {readingMinutes(guide)} min read</p></header>
      <div className="guide-hero"><Image src={guide.image} alt={guide.imageAlt} fill sizes="(max-width: 760px) 100vw, 720px" priority /></div>
      <p className="guide-intro">{guide.intro}</p>
      {guide.sections.map((section) => <section key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}{section.list && <ul>{section.list.map((item) => <li key={item}>{item}</li>)}</ul>}</section>)}
    </article>
    {product && <aside className="guide-cta"><div><strong>{product.title}</strong><span>From {money(Math.min(...product.variants.map((variant) => variant.priceInr)))} · preview before making · free insured delivery</span></div><Link className="button button-clay" href={`/products/${product.slug}`}>Start yours</Link></aside>}
    {others.length > 0 && <nav className="guide-more" aria-label="More guides"><h2>More guides</h2><ul>{others.map((item) => <li key={item.slug}><Link href={`/guides/${item.slug}`}>{item.title}</Link></li>)}<li><Link href="/gifts">Gift ideas for every occasion</Link></li></ul></nav>}
  </div></main>;
}
