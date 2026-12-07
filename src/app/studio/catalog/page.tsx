import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { addVariant, adjustPrices, archiveVariant, saveProduct, saveVariant } from "@/app/studio/catalog/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { requireAdmin } from "@/lib/auth";
import { money } from "@/lib/site";

export const metadata: Metadata = { title: "Catalog" };

const messages: Record<string, [string, boolean?]> = {
  "product-saved": ["Product saved. The storefront refreshes automatically."],
  "variant-saved": ["Pricing saved. The storefront refreshes automatically."],
  "product-invalid": ["Use a lowercase slug with hyphens (e.g. family-portrait) and a title of at least 3 characters.", true],
  "slug-taken": ["Another product already uses that slug.", true],
  "image-host": ["Image links must come from images.unsplash.com or your Supabase storage. Upload a file instead.", true],
  "image-invalid": ["Cover images must be JPG, PNG, WEBP or AVIF under 6 MB.", true],
  "variant-invalid": ["Check the size, frame and price values.", true],
  "variant-exists": ["That size/frame/detail combination already exists.", true],
  "save-error": ["That change could not be saved. If you just archived an option, make sure the Batch 3 catalog migration has been run.", true],
  "compare-invalid": ["A “was” price must be higher than the selling price. Leave it blank for no strike-through.", true],
  "variant-archived": ["Option archived. It’s hidden from the shop; old orders keep their details."],
  "variant-restored": ["Option restored. Switch it on when you want it in the shop."],
};

type Variant = { id: string; dimension: string; frame_finish: string; string_density: string; price_inr: number; compare_at_price_inr: number | null; is_active: boolean; sort_order: number; archived_at?: string | null };
type Product = { id: string; slug: string; title: string; subtitle: string; description: string; badge: string | null; cover_image_url: string | null; is_active: boolean; sort_order: number; seo_title: string | null; seo_description: string | null; gallery_image_urls: string[] | null; product_variants: Variant[] | null };

function ProductFields({ product }: { product?: Product }) {
  const fid = (name: string) => `${name}-${product?.id || "new"}`;
  return <>
    <div className="field-grid field-grid-3"><div className="field"><label htmlFor={fid("title")}>Title</label><input id={fid("title")} name="title" required maxLength={120} defaultValue={product?.title} /></div><div className="field"><label htmlFor={fid("slug")}>URL slug</label><input id={fid("slug")} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} defaultValue={product?.slug} /></div><div className="field"><label htmlFor={fid("badge")}>Badge</label><input id={fid("badge")} name="badge" maxLength={40} defaultValue={product?.badge || ""} placeholder="Most loved" /></div></div>
    <div className="field"><label htmlFor={fid("subtitle")}>Subtitle</label><input id={fid("subtitle")} name="subtitle" maxLength={160} defaultValue={product?.subtitle} /></div>
    <div className="field"><label htmlFor={fid("description")}>Description</label><textarea id={fid("description")} name="description" rows={3} maxLength={3000} defaultValue={product?.description} /></div>
    <div className="field-grid"><div className="field"><label htmlFor={fid("seoTitle")}>SEO title <span>(≤ 60 chars, optional)</span></label><input id={fid("seoTitle")} name="seoTitle" maxLength={70} defaultValue={product?.seo_title || ""} /></div><div className="field"><label htmlFor={fid("seoDescription")}>SEO description <span>(≤ 160 chars, optional)</span></label><input id={fid("seoDescription")} name="seoDescription" maxLength={170} defaultValue={product?.seo_description || ""} /></div></div>
    <div className="field-grid field-grid-3"><div className="field"><label htmlFor={fid("coverImage")}>Upload cover image</label><input id={fid("coverImage")} name="coverImage" type="file" accept="image/jpeg,image/png,image/webp,image/avif" /></div><div className="field"><label htmlFor={fid("coverImageUrl")}>…or image URL</label><input id={fid("coverImageUrl")} name="coverImageUrl" type="url" defaultValue="" placeholder={product?.cover_image_url ? "Keep current image" : "https://images.unsplash.com/…"} /></div><div className="field"><label htmlFor={fid("sortOrder")}>Sort order</label><input id={fid("sortOrder")} name="sortOrder" type="number" defaultValue={product?.sort_order ?? 0} /></div></div>
    <div className="field-grid"><div className="field"><label htmlFor={fid("galleryUrls")}>Slideshow images <span>(one link per line, shown after the cover; delete a line to remove it)</span></label><textarea id={fid("galleryUrls")} name="galleryUrls" rows={4} defaultValue={(product?.gallery_image_urls || []).join("\n")} placeholder="/art/portrait-studio-scarf.jpg" /></div><div className="field"><label htmlFor={fid("galleryImages")}>Add slideshow images <span>(select several; JPG, PNG, WEBP, AVIF up to 6 MB each)</span></label><input id={fid("galleryImages")} name="galleryImages" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" /></div></div>
    <label className="check-row"><input type="checkbox" name="isActive" defaultChecked={product?.is_active ?? false} /> Visible on the storefront</label>
  </>;
}

export default async function StudioCatalogPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { message } = await searchParams;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("products")
    .select("id,slug,title,subtitle,description,badge,cover_image_url,is_active,sort_order,seo_title,seo_description,gallery_image_urls,product_variants(*)")
    .order("sort_order");
  const products = (data || []) as Product[];
  const notice = message ? messages[message] : undefined;

  return <main className="studio-page">
    <div className="studio-heading"><div className="eyebrow">Catalog &amp; pricing</div><h1>Products</h1><p>Edit products, sizes, frame finishes, thread detail and prices. Checkout always charges the prices saved here.</p></div>
    {notice && <p className={`auth-message${notice[1] ? " auth-error" : ""}`} role="status">{notice[0]}</p>}
    {error && <div className="empty-state">The catalog could not be loaded. Confirm all migrations have been applied.</div>}
    {!error && !products.length && <div className="setup-card">No products yet. Run <code>supabase/migrations/202610280002_seed_catalog.sql</code> to load the starter catalog, or add a product below.</div>}
    <div className="studio-orders">{products.map((product) => {
      const allVariants = [...(product.product_variants || [])].sort((a, b) => a.sort_order - b.sort_order);
      const variants = allVariants.filter((variant) => !variant.archived_at);
      const archived = allVariants.filter((variant) => variant.archived_at);
      const active = variants.filter((variant) => variant.is_active);
      return <article className="studio-order" key={product.id}>
        <details className="studio-card-details"><summary className="catalog-summary">
          <div className="catalog-thumb">{product.cover_image_url && <Image src={product.cover_image_url} alt="" fill sizes="64px" />}</div>
          <div><strong>{product.title}</strong><span className="muted">/products/{product.slug} · {active.length} active option{active.length === 1 ? "" : "s"} · {active.length ? `from ${money(Math.min(...active.map((variant) => variant.price_inr)))}` : "not on sale"}</span></div>
          <span className={`status-pill${product.is_active ? "" : " muted-pill"}`}>{product.is_active ? "Live" : "Hidden"}</span>
        </summary>
          <form action={saveProduct} encType="multipart/form-data" className="studio-form"><input type="hidden" name="id" value={product.id} /><ProductFields product={product} /><div className="studio-form-foot"><Link className="text-link" href={`/products/${product.slug}`} target="_blank">View on site</Link><button className="button" type="submit">Save product</button></div></form>
          <div className="variant-table-wrap"><table className="studio-table"><thead><tr><th>Size</th><th>Frame</th><th>Detail</th><th>Price (₹) · “was” (₹, optional) · order · active</th><th /></tr></thead><tbody>
            {variants.map((variant) => <tr key={variant.id}><td>{variant.dimension}</td><td>{variant.frame_finish}</td><td>{variant.string_density}</td><td><form action={saveVariant} className="variant-form"><input type="hidden" name="id" value={variant.id} /><input name="price" type="number" min={1} step={1} defaultValue={variant.price_inr} aria-label="Price in rupees" /><input name="compareAt" type="number" min={1} step={1} defaultValue={variant.compare_at_price_inr ?? ""} placeholder="was" aria-label="Real former price in rupees (optional)" /><input name="sortOrder" type="number" defaultValue={variant.sort_order} aria-label="Sort order" /><input type="checkbox" name="isActive" defaultChecked={variant.is_active} aria-label="Active" /><button className="button button-outline" type="submit">Save</button></form></td><td><form action={archiveVariant}><input type="hidden" name="id" value={variant.id} /><ConfirmButton className="text-link" message={`Archive ${variant.dimension} · ${variant.frame_finish}? It disappears from the shop; you can restore it later.`}>Archive</ConfirmButton></form></td></tr>)}
          </tbody></table>
          <p className="muted catalog-hint">Only fill in “was” with a price you really charged before; it shows struck through with “% off”.</p>
          {archived.length > 0 && <details className="archived-options"><summary>{archived.length} archived option{archived.length === 1 ? "" : "s"}</summary><ul>{archived.map((variant) => <li key={variant.id}>{variant.dimension} · {variant.frame_finish} · {variant.string_density} · {money(variant.price_inr)} <form action={archiveVariant}><input type="hidden" name="id" value={variant.id} /><input type="hidden" name="restore" value="1" /><button className="text-link" type="submit">Restore</button></form></li>)}</ul></details>}
          </div>
          <div className="studio-split">
            <form action={addVariant} className="studio-inline-form"><input type="hidden" name="productId" value={product.id} /><input name="dimension" placeholder="24 × 36 in" required maxLength={40} aria-label="Size" /><input name="frameFinish" placeholder="Matte black" required maxLength={40} aria-label="Frame finish" /><input name="stringDensity" placeholder="Standard" maxLength={40} aria-label="Thread detail" /><input name="price" type="number" min={1} placeholder="₹" required aria-label="Price" /><button className="button button-outline" type="submit">Add option</button></form>
            <form action={adjustPrices} className="studio-inline-form"><input type="hidden" name="productId" value={product.id} /><input name="percent" type="number" min={-50} max={50} step={1} placeholder="%" required aria-label="Percent change" /><ConfirmButton className="button button-outline" message={`Change every price of ${product.title} by this percentage? Customers see the new prices straight away.`}>Adjust all prices by %</ConfirmButton></form>
          </div>
        </details>
      </article>;
    })}</div>
    <section className="studio-section"><h2>Add a product</h2><form action={saveProduct} encType="multipart/form-data" className="studio-form studio-order"><ProductFields /><div className="studio-form-foot"><span className="muted">Add sizes and prices after saving. Products with no active options stay hidden.</span><button className="button" type="submit">Create product</button></div></form></section>
  </main>;
}
