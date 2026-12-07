import { getProducts } from "@/lib/catalog";
import { sizeLabel } from "@/lib/product-content";
import { absoluteImage, absoluteUrl, brand } from "@/lib/site";

/**
 * Google Merchant Center product feed (audit CK-55): one item per active size/frame option, grouped by product.
 * Add https://craftkiya.com/feeds/google-merchant.xml as a scheduled-fetch feed in Merchant Center.
 */
export const revalidate = 3600;

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const tag = (name: string, value: string | number) => `<g:${name}>${escape(String(value))}</g:${name}>`;

export async function GET() {
  const products = (await getProducts()).filter((product) => product.variants.every((variant) => variant.id));
  const items = products.flatMap((product) => product.variants.map((variant) => {
    const link = absoluteUrl(`/products/${product.slug}`);
    const several = product.variants.length > 1;
    return `<item>
${tag("id", variant.id as string)}
${tag("item_group_id", product.slug)}
${tag("title", several ? `${product.title}, ${sizeLabel(variant.dimension)}` : `${product.title}, ${sizeLabel(variant.dimension)}, Handmade`)}
${tag("description", `${product.description} Digital preview to approve before making. Free insured delivery across India.`.slice(0, 5000))}
${tag("link", link)}
${tag("image_link", absoluteImage(product.image))}
${product.images.slice(1, 6).map((image) => tag("additional_image_link", absoluteImage(image))).join("\n")}
${tag("availability", "in_stock")}
${tag("price", `${(variant.compareAtInr ?? variant.priceInr).toFixed(2)} INR`)}
${variant.compareAtInr ? tag("sale_price", `${variant.priceInr.toFixed(2)} INR`) : ""}
${tag("brand", brand.name)}
${tag("condition", "new")}
${tag("identifier_exists", "no")}
${tag("google_product_category", "Home & Garden > Decor > Artwork > Posters, Prints, & Visual Artwork")}
${tag("product_type", "Home Decor > Wall Art > String Art Portraits")}
${tag("size", variant.dimension)}
${tag("color", variant.frameFinish)}
${tag("is_bundle", "no")}
${tag("min_handling_time", 7)}
${tag("max_handling_time", 10)}
<g:shipping>${tag("country", "IN")}${tag("service", "Insured courier")}${tag("price", "0.00 INR")}${tag("min_transit_time", 2)}${tag("max_transit_time", 6)}</g:shipping>
</item>`.replace(/\n{2,}/g, "\n");
  }));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${escape(brand.name)} products</title>
<link>${escape(absoluteUrl("/"))}</link>
<description>Handmade string-art portraits from your photo</description>
${items.join("\n")}
</channel>
</rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" } });
}
