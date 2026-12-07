import type { MetadataRoute } from "next";
import { getProducts } from "@/lib/catalog";
import { guides } from "@/lib/guides";
import { landingPages } from "@/lib/landing-pages";
import { absoluteImage, absoluteUrl } from "@/lib/site";

export const revalidate = 3600;

const contentUpdated = { products: "2026-12-10", landingPages: "2026-12-10", contact: "2026-10-29", policies: "2026-10-27", about: "2026-12-10" };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Real content dates rather than "now" on every URL (audit CK-20). Update these when the copy changes.
  const products = await getProducts();
  const productDate = (updatedAt?: string) => new Date(updatedAt || contentUpdated.products);
  const newestProduct = new Date(Math.max(...products.map((product) => productDate(product.updatedAt).getTime())));
  const landing = new Date(contentUpdated.landingPages);
  return [
    { url: absoluteUrl("/"), lastModified: newestProduct > landing ? newestProduct : landing, changeFrequency: "weekly", priority: 1 },
    ...products.map((product) => ({ url: absoluteUrl(`/products/${product.slug}`), lastModified: productDate(product.updatedAt), changeFrequency: "weekly" as const, priority: 0.9, images: [absoluteImage(product.image)] })),
    { url: absoluteUrl("/gifts"), lastModified: landing, changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteUrl("/about"), lastModified: new Date(contentUpdated.about), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("/guides"), lastModified: new Date(Math.max(...guides.map((guide) => new Date(guide.updated).getTime()))), changeFrequency: "weekly", priority: 0.6 },
    ...guides.map((guide) => ({ url: absoluteUrl(`/guides/${guide.slug}`), lastModified: new Date(guide.updated), changeFrequency: "monthly" as const, priority: 0.6, images: [absoluteImage(guide.image)] })),
    { url: absoluteUrl("/contact"), lastModified: new Date(contentUpdated.contact), changeFrequency: "monthly", priority: 0.5 },
    ...landingPages.map((page) => ({ url: absoluteUrl(page.route), lastModified: landing, changeFrequency: "monthly" as const, priority: 0.7 })),
    ...["shipping", "returns", "privacy", "terms"].map((slug) => ({ url: absoluteUrl(`/policies/${slug}`), lastModified: new Date(contentUpdated.policies), changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
