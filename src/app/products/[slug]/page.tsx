import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PriceTag } from "@/components/price-tag";
import { BeforeAfterGallery } from "@/components/before-after";
import { beforeAfterPairs } from "@/lib/before-after";
import { ProductConfigurator } from "@/components/product-configurator";
import { ProductGallery } from "@/components/product-gallery";
import { FaqList, ProductGrid, ReviewGallery, faqJsonLd } from "@/components/storefront-sections";
import { getProduct, getProducts, isPurchasable, optionValues, priceRange, type Product } from "@/lib/catalog";
import { getReviews, summarizeReviews, type Review } from "@/lib/storefront";
import { absoluteImage, absoluteUrl, brand, jsonLd, money } from "@/lib/site";
import { getSettings, phoneDigits } from "@/lib/settings";
import { productFaqs, sizeLabel, timelineLine } from "@/lib/product-content";
import { landingPages } from "@/lib/landing-pages";

export const revalidate = 300;
export const dynamicParams = true;

type Params = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return (await getProducts()).map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: "Product not found", robots: { index: false } };
  const { low } = priceRange(product);
  // Titles ≤ 60 characters with " | Craftkiya"; descriptions 120–158 (audit CK-15).
  const title = product.seoTitle || `${product.title} from Photo`;
  const description = product.seoDescription || `Handmade ${sizeLabel(product.variants[0].dimension)} ${product.title.toLowerCase()}, threaded from your photo. Approve a preview first. Free delivery in India. From ${money(low)}.`;
  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { title: product.title, description, url: `/products/${product.slug}`, images: [{ url: product.image, width: 1400, height: 1400, alt: product.title }], type: "website" },
    twitter: { card: "summary_large_image", title: product.title, description, images: [product.image] },
  };
}

const shippingDetails = {
  "@type": "OfferShippingDetails",
  shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "INR" },
  shippingDestination: { "@type": "DefinedRegion", addressCountry: "IN" },
  deliveryTime: {
    "@type": "ShippingDeliveryTime",
    handlingTime: { "@type": "QuantitativeValue", minValue: 7, maxValue: 10, unitCode: "DAY" },
    transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 6, unitCode: "DAY" },
  },
};
const returnPolicy = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "IN",
  returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
  merchantReturnLink: absoluteUrl("/policies/returns"),
};

/** A ProductGroup with one Product + Offer per size/frame option (audit CK-53). Ratings only from published reviews. */
function productJsonLd(product: Product, reviews: Review[]) {
  const url = absoluteUrl(`/products/${product.slug}`);
  const summary = summarizeReviews(reviews);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const images = product.images.map(absoluteImage);
  const variesBy = [
    ...(new Set(product.variants.map((variant) => variant.dimension)).size > 1 ? ["https://schema.org/size"] : []),
    ...(new Set(product.variants.map((variant) => variant.frameFinish)).size > 1 ? ["https://schema.org/color"] : []),
  ];
  return {
    "@type": "ProductGroup",
    "@id": `${url}#product`,
    name: product.title,
    description: product.description,
    image: images,
    url,
    productGroupID: product.slug,
    brand: { "@type": "Brand", name: brand.name },
    material: "Thread, steel pins and wood",
    ...(variesBy.length ? { variesBy } : {}),
    hasVariant: product.variants.map((variant, index) => ({
      "@type": "Product",
      name: `${product.title}, ${variant.dimension}, ${variant.frameFinish}`,
      sku: variant.id || `${product.slug}-${index + 1}`,
      image: images[0],
      size: variant.dimension,
      color: variant.frameFinish,
      offers: {
        "@type": "Offer",
        url,
        price: variant.priceInr,
        priceCurrency: "INR",
        priceValidUntil: nextYear,
        availability: "https://schema.org/MadeToOrder",
        itemCondition: "https://schema.org/NewCondition",
        seller: { "@id": absoluteUrl("/#organization") },
        shippingDetails,
        hasMerchantReturnPolicy: returnPolicy,
      },
    })),
    ...(summary ? {
      aggregateRating: { "@type": "AggregateRating", ratingValue: summary.average, reviewCount: summary.count, bestRating: 5, worstRating: 1 },
      review: reviews.slice(0, 5).map((review) => ({ "@type": "Review", reviewRating: { "@type": "Rating", ratingValue: review.rating, bestRating: 5 }, author: { "@type": "Person", name: review.customerName }, reviewBody: review.text, datePublished: review.createdAt.slice(0, 10) })),
    } : {}),
  };
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const [product, products, allReviews, settings] = await Promise.all([getProduct(slug), getProducts(), getReviews(), getSettings()]);
  if (!product) notFound();
  const reviews = allReviews.filter((review) => review.productId === product.id);
  const summary = summarizeReviews(reviews);
  const sizes = optionValues(product.variants, "dimension");
  const finishes = optionValues(product.variants, "frameFinish");
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      productJsonLd(product, reviews),
      faqJsonLd(productFaqs),
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") }, { "@type": "ListItem", position: 2, name: "The collection", item: absoluteUrl("/#collection") }, { "@type": "ListItem", position: 3, name: product.title, item: absoluteUrl(`/products/${product.slug}`) }] },
    ],
  };
  const variant = product.variants[0];
  const several = product.variants.length > 1;
  const occasions = landingPages.filter((page) => page.productSlug === product.slug).slice(0, 4);
  const { low } = priceRange(product);
  const digits = phoneDigits(settings.whatsapp);
  const whatsapp = digits.length >= 10 ? { digits, productUrl: absoluteUrl(`/products/${product.slug}`) } : undefined;
  return <main className="product-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
    <div className="wrap">
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link> / <Link href="/#collection">The collection</Link> / <span aria-current="page">{product.title}</span></nav>
      <div className="product-detail-grid">
        <ProductGallery images={product.images} title={product.title} />
        <div className="product-detail-copy">
          {product.badge && <div className="eyebrow">{product.badge}</div>}
          <h1>{product.title}</h1>
          {summary && <a className="rating-link" href="#product-reviews"><span className="stars">★★★★★</span> {summary.average} · {summary.count} review{summary.count === 1 ? "" : "s"}</a>}
          <div className="pdp-price">{several ? <span className="price-from">From <strong>{money(low)}</strong></span> : <PriceTag price={variant.priceInr} compareAt={variant.compareAtInr} size="lg" />}<small>{several ? "Choose a size below · " : `${sizeLabel(variant.dimension)} · `}Inclusive of all taxes · Free insured delivery</small><small className="pdp-timeline">{timelineLine}</small></div>
          {settings.artisanName && <p className="maker-line">Handmade in India by <strong>{settings.artisanName}</strong>{settings.artisanNote && <> · {settings.artisanNote}</>}</p>}
          <ProductConfigurator product={product} purchasable={isPurchasable(product)} showPrice={several} whatsapp={whatsapp} detailed />
          <div className="pdp-accordions">
            <details className="pdp-accordion"><summary>Description<span aria-hidden="true">+</span></summary><div className="pdp-accordion-body">
              <p>{product.description}</p>
              <dl className="spec-list"><div><dt>{sizes.length > 1 ? "Sizes" : "Size"}</dt><dd>{sizes.join(" · ")}</dd></div><div><dt>{finishes.length > 1 ? "Frames" : "Frame"}</dt><dd>{finishes.join(" · ")}</dd></div><div><dt>Materials</dt><dd>One continuous black thread wound on pins around a circular ring frame</dd></div><div><dt>Timeline</dt><dd>Preview in 2–3 working days · made in 5–7 days after approval</dd></div></dl>
            </div></details>
            <details className="pdp-accordion"><summary>Shipping &amp; returns<span aria-hidden="true">+</span></summary><div className="pdp-accordion-body">
              <p><strong>Free insured delivery across India.</strong> Your digital preview is ready in 2–3 working days; after you approve it, your portrait is made in 5–7 working days and then shipped, usually arriving in 2–6 days. Tracking appears in your account.</p>
              <p><strong>Returns.</strong> Each portrait is made to order from your photo, so we can’t accept change-of-mind returns. If it arrives damaged or differs from the preview you approved, tell us within 48 hours and we’ll repair or remake it.</p>
              <p><Link className="text-link" href="/policies/shipping">Shipping policy</Link> · <Link className="text-link" href="/policies/returns">Returns policy</Link></p>
            </div></details>
          </div>
        </div>
      </div>
      {beforeAfterPairs.length > 0 && <section className="section section-tight ba-section-pdp"><div className="section-heading"><div><div className="eyebrow">From photo to thread</div><h2>See the transformation.</h2></div><p>A customer’s original photo next to the finished, hand-threaded portrait.</p></div><BeforeAfterGallery pairs={beforeAfterPairs} /></section>}
      {reviews.length > 0 && <section className="section" id="product-reviews"><div className="section-heading"><div><div className="eyebrow">Kind words</div><h2>From people who gave one.</h2></div></div><ReviewGallery reviews={reviews} /></section>}
      {occasions.length > 0 && <p className="inline-links popular-for">Popular for: {occasions.map((page, index) => <span key={page.route}>{index > 0 && ", "}<Link href={page.route}>{page.label.toLowerCase()}</Link></span>)}.</p>}
      <section className="section section-tight pdp-faq"><div className="section-heading"><div><div className="eyebrow">Good to know</div><h2>Questions, answered.</h2></div></div><FaqList faqs={productFaqs} /></section>
      {products.length > 1 && <section className="section section-tight"><div className="section-heading"><div><div className="eyebrow">You may also love</div><h2>More ways to keep a moment.</h2></div></div><ProductGrid products={products.filter((item) => item.slug !== product.slug)} /></section>}
    </div>
  </main>;
}
