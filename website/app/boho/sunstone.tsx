import { siteTarget } from "@/config/site-target";
import Link from "next/link";
import { ProductImageGallery } from "@/components/product-image-gallery";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { visibleProducts } from "@/content/products";

// The editorial photos belong to the single bracelet, not the matching set.
// Never expose a checkout or synthesize an inventory record for the editorial page.
const bracelet = visibleProducts.find(product => product.sku === "CP-2026-0021" && product.slug === "cp-2026-0021-sonnenstein-armband");
export const sunstonePreviewSlug = bracelet || !siteTarget.isTest ? null : "sonnenstein-im-detail";
const slug = bracelet?.slug ?? sunstonePreviewSlug;
export const sunstoneHref = slug ? `/armbaender/${slug}/` : "/armbaender/";

export async function SunstoneDetail() {
  const [{ default: portrait }, { default: wrist }] = await Promise.all([
    import("./sonnenstein.webp"), import("./handgelenk.webp"),
  ]);
  const photos = [portrait, wrist].map(({ src, width, height }, index) => ({
    src, width, height, imageId: String(index), fileName: src.split("/").pop()!,
    alt: index === 0 ? "Sonnenstein-Armband mit kupferfarbenen Zwischenperlen" : "Sonnenstein-Armband am Handgelenk",
    isMain: index === 0,
  }));
  return (
    <div className="v2-page">
      <SiteHeader />
      <main id="main-content" className="content-shell product-detail boho-feature">
        <div className="product-detail-media">
          <ProductImageGallery images={photos} variant="detail" productName="Sonnenstein-Armband" />
        </div>
        <div className="product-detail-copy">
          <h1>Sonnenstein-Armband</h1>
          <p>Von hellem Apricot bis zu warmem Kupfer: Zwischen den unterschiedlich
            gefärbten Sonnensteinperlen sitzen feine Edelstahlspacer und schimmernde Lavaperlen.</p>
          <dl className="product-detail-facts">
            <div><dt>Materialien</dt><dd>Sonnenstein, Lavaperlen, Edelstahl und Elastikband</dd></div>
            <div><dt>Armbandumfang</dt><dd>18,5 cm</dd></div>
            <div><dt>Perlengröße</dt><dd>6 mm</dd></div>
          </dl>
          <p>Dieses Armband ist im Testshop nur zur Ansicht.</p>
          <Link className="boho-cta" href="/armbaender/">Alle Armbänder <span aria-hidden="true">→</span></Link>
          <Link className="v2-text-link" href="/material-pflege/">Material &amp; Pflege</Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
