import Link from "next/link";

import { CatalogGrid } from "@/components/catalog-grid";
import { ProductImageGallery } from "@/components/product-image-gallery";
import type { PublicProduct } from "@/content/products";
import { money } from "@/lib/cart-client";
import { productHref } from "@/lib/product-seo";

type ProductListProps = {
  products: PublicProduct[];
  headingLevel?: "h2" | "h3";
  prioritizeFirstImage?: boolean;
  showDetailLinks?: boolean;
  setsAnchor?: string;
};

// Display filters only. Unclassified stones stay visible in the full catalogue.
const colorFamilies: [string, RegExp][] = [
  ["Blau", /sodalith|blau|falkenauge/i],
  ["Braun", /tigerauge[- ]falkenauge|^tigerauge/i],
  ["Grün", /serpentin|amazonit|chrysocoll|türkis/i],
  ["Orange", /sonnenstein|[ck]arneol/i],
  ["Rosa", /rosenquarz/i],
  ["Schwarz", /lava|obsidian/i],
  ["Violett", /amethyst/i],
  ["Weiß & Klar", /bergkristall|crashed crystall/i],
];
function stoneColors(materials: string[]) {
  return colorFamilies.filter(([, pattern]) => materials.some(stone => pattern.test(stone)))
    .map(([family]) => family);
}

function CatalogDetailLink({ product }: { product: PublicProduct }) {
  const label = product.custom ? "Wunscharmband ansehen"
    : product.slug.endsWith("-set") ? "Set ansehen" : "Armband ansehen";
  return (
    <a className="v2-text-link product-card-detail-link" href={productHref(product)}
      aria-label={`${label} (${product.publicTitle})`}>
      {label}
    </a>
  );
}

export function ProductList({
  products,
  headingLevel = "h2",
  prioritizeFirstImage = false,
  showDetailLinks = false,
  setsAnchor,
}: ProductListProps) {
  const Heading = headingLevel;

  const cards = products.map((product, index) => (
    <article
      className="product-card"
      key={product.sku}
    >
      <ProductImageGallery
        images={product.images}
        productName={product.publicTitle}
        variant="card"
        href={productHref(product)}
        prioritize={prioritizeFirstImage && index === 0}
      />
      <div className="product-card-copy">
        <Heading>
          <Link href={`/armbaender/${product.slug}/`} prefetch={false}>
            {showDetailLinks ? product.catalogLinkText ?? product.publicTitle : product.publicTitle}
          </Link>
        </Heading>
        <p className="product-card-price">
          {product.custom ? "Preis nach Absprache" : money(product.priceMinor)}
        </p>
        {!product.custom && !product.salesEnabled ? (
          <p className="product-status product-status--sold">
            Nicht verfügbar
          </p>
        ) : null}
        {product.custom ? <p className="custom-sizing">Größe und Perlen nach Wunsch</p> : (
        <dl className="product-facts">
          <div>
            <dt>Materialien</dt>
            <dd>{product.materials.join(", ")}</dd>
          </div>
          <div>
            <dt>Metallelemente</dt>
            <dd>
              {product.metalElements.length > 0
                ? product.metalElements.join(", ")
                : "Keine"}
            </dd>
          </div>
          <div>
            <dt>Armbandumfang</dt>
            <dd>{product.displaySize}</dd>
          </div>
          <div>
            <dt>Perlengröße</dt>
            <dd>{product.displayPearlSize}</dd>
          </div>
        </dl>
        )}
        {showDetailLinks && <CatalogDetailLink product={product} />}
      </div>
    </article>
  ));
  if (!showDetailLinks) return <div className="products-grid">{cards}</div>;
  const facets = products.map(product => ({
    colors: stoneColors(product.materials),
    size: product.displayPearlSize,
    set: product.slug.endsWith("-set"),
  }));
  return <CatalogGrid facets={facets} setsAnchor={setsAnchor}>{cards}</CatalogGrid>;
}
