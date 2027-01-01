import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { money } from "@/lib/cart-client";
import { JsonLd } from "@/components/json-ld";
import { merchantOfferPolicies, merchantOrganizationStructuredData } from "@/lib/merchant-policies";
import { ProductImageGallery } from "@/components/product-image-gallery";
import { ProductShippingSummary } from "@/components/product-shipping-summary";
import { ShopBuyNow } from "@/components/shop-buy-now";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { siteTarget } from "@/config/site-target";
import { SunstoneDetail, sunstonePreviewSlug } from "@/app/boho/sunstone";
import {
  detailProducts,
  findDetailProduct,
  mainProductImage,
  visibleProducts,
  type PublicProduct,
} from "@/content/products";
import {
  breadcrumbStructuredData,
  inquiryPageStructuredData,
  productBreadcrumbs,
  productDetailTitle,
  productHref,
  productStructuredData,
  productSummary,
} from "@/lib/product-seo";

type ProductDetailPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

const matchingProductBySku: Partial<Record<string, { sku: string; label?: string }>> = {
  "CP-2026-0010": { sku: "CP-2026-0025" },
  "CP-2026-0012": { sku: "CP-2026-0027" },
  "CP-2026-0015": { sku: "CP-2026-0029" },
  "CP-2026-0018": { sku: "CP-2026-0028" },
  "CP-2026-0019": { sku: "CP-2026-0024", label: "Passendes Rosenquarz-Zweier-Set ansehen" },
  "CP-2026-0021": { sku: "CP-2026-0033", label: "Zum Sonnenstein-Armband-Set für Erwachsene und Kinder" },
  "CP-2026-0025": { sku: "CP-2026-0010", label: "Zum einzelnen Amazonit-Armband" },
  "CP-2026-0027": { sku: "CP-2026-0012", label: "Zum einzelnen Karneol-Armband" },
  "CP-2026-0028": { sku: "CP-2026-0018", label: "Zum einzelnen Bergkristall-Armband" },
  "CP-2026-0029": { sku: "CP-2026-0015", label: "Zum einzelnen Armband mit afrikanischem Türkis" },
};

function formatDescriptionParagraphs(
  description: string,
  productTitle: string,
): string[] {
  const paragraphs = description
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length > 1 && paragraphs[0] === productTitle.trim()) {
    return paragraphs.slice(1);
  }

  return paragraphs;
}

function ProductDescription({ product }: { product: PublicProduct }) {
  const document = product.descriptionDocument;
  const descriptionTitle = product.descriptionTitle ?? product.publicTitle;

  if (document) {
    const blocks = document.blocks.length > 1 &&
      document.blocks[0].spans.map((span) => span.text).join("").trim() ===
        descriptionTitle.trim()
      ? document.blocks.slice(1)
      : document.blocks;

    return (
      <div className="product-lede product-description-rich">
        {blocks.map((block, blockIndex) => (
          <p key={`block-${blockIndex}`}>
            {block.spans.map((span, spanIndex) => (
              <span
                className={[
                  "product-description-span",
                  span.bold ? "product-description-span--bold" : "",
                  span.italic ? "product-description-span--italic" : "",
                  `product-description-span--font-${span.font}`,
                  `product-description-span--size-${span.size}`,
                ].filter(Boolean).join(" ")}
                key={`span-${blockIndex}-${spanIndex}`}
              >
                {span.text}
              </span>
            ))}
          </p>
        ))}
      </div>
    );
  }

  const paragraphs = formatDescriptionParagraphs(
    product.description,
    descriptionTitle,
  );
  return (
    <div className="product-lede">
      {paragraphs.map((paragraph, index) => (
        <p key={`${index}-${paragraph}`}>{paragraph}</p>
      ))}
    </div>
  );
}

function RelatedPhoto({ product }: { product: PublicProduct }) {
  const photo = mainProductImage(product);
  if (!photo) return null;
  return <Image alt="" width={photo.width} height={photo.height} loading="lazy"
    src={photo.webpPreviews?.[640] ?? photo.previews?.[640] ?? photo.src} unoptimized />;
}

export const dynamicParams = false;
export const dynamic = "force-static";

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const pages = detailProducts.map((product) => ({
    slug: product.slug,
  }));
  if (siteTarget.isTest && sunstonePreviewSlug) pages.push({ slug: sunstonePreviewSlug });
  return pages.length ? pages : [{ slug: "__empty" }];
}

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = findDetailProduct(slug);

  if (!product) {
    if (siteTarget.isTest && slug === sunstonePreviewSlug) {
      return { title: "Sonnenstein-Armband im Detail", alternates: { canonical: `/armbaender/${slug}/` } };
    }
    return {};
  }

  const image = mainProductImage(product);
  const title = productDetailTitle(product);
  const description = product.metaDescription ?? productSummary(product);

  return {
    title: product.seoTitle ?? title,
    description,
    alternates: {
      canonical: productHref(product),
    },
    robots: siteTarget.isTest
      ? {
          index: false,
          follow: false,
          noimageindex: true,
        }
      : {
          index: true,
          follow: true,
        },
    openGraph: image
      ? {
          title,
          description,
          url: productHref(product),
          images: [
            {
              url: image.src,
              width: image.width,
              height: image.height,
              alt: image.alt,
              type: "image/jpeg",
            },
          ],
        }
      : undefined,
  };
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { slug } = await params;
  const product = findDetailProduct(slug);

  if (!product) {
    if (siteTarget.isTest && slug === sunstonePreviewSlug) return <SunstoneDetail />;
    notFound();
  }

  const compactPurchase = product.sku === "CP-2026-0010" || product.sku === "CP-2026-0019";
  const measurements = (
    <dl className="quick-spec">
      <div>
        <dt>Armbandumfang</dt>
        <dd>{product.displaySize} <Link className="size-help" href="/armbandgroesse/" prefetch={false}>Größenhilfe</Link></dd>
      </div>
      <div><dt>Perlengröße</dt><dd>{product.displayPearlSize}</dd></div>
    </dl>
  );
  const breadcrumbs = productBreadcrumbs(product);
  const structuredProduct = siteTarget.isTest || product.custom ? undefined : productStructuredData(product);
  const structuredInquiry = !siteTarget.isTest && product.custom ? inquiryPageStructuredData(product) : null;
  const organization = siteTarget.isTest ? null : merchantOrganizationStructuredData();
  const matchingLink = matchingProductBySku[product.sku];
  const matchingProduct = visibleProducts.find((candidate) => candidate.sku === matchingLink?.sku);
  const similarProducts = product.custom ? [] : visibleProducts
    .filter((candidate): candidate is Exclude<PublicProduct, { custom: true }> =>
      candidate.sku !== product.sku && candidate !== matchingProduct && !candidate.custom)
    .map((candidate) => ({
      candidate,
      score: product.materials.filter((material) => candidate.materials.includes(material)).length * 2
        + product.metalElements.filter((metal) => candidate.metalElements.includes(metal)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);

  return (
    <div className="v2-page">
      <SiteHeader />

      <main id="main-content" className="product-detail-main">
        {!siteTarget.isTest ? <JsonLd data={breadcrumbStructuredData(breadcrumbs)} /> : null}
        {organization ? <JsonLd data={organization} /> : null}
        {structuredInquiry ? <JsonLd data={structuredInquiry} /> : null}
        <nav className="product-breadcrumbs" aria-label="Brotkrumennavigation">
          <div className="content-shell">
            <ol>
              {breadcrumbs.map(({ name, href }, index) => (
                <li key={href}>
                  {index === breadcrumbs.length - 1
                    ? <span aria-current="page">{name}</span>
                    : <Link className="product-back-link" href={href}>{name}</Link>}
                </li>
              ))}
            </ol>
          </div>
        </nav>
        <article
          className="content-shell product-detail"
          data-compact-purchase={compactPurchase || undefined}
          data-product-id={product.productId}
          data-product-version={product.productVersion}
        >
          <div className="product-detail-media">
            <ProductImageGallery
              images={product.images}
              productName={product.publicTitle}
              variant="detail"
            />
          </div>

          <div className="product-detail-copy">
            <h1>{productDetailTitle(product)}</h1>
            {product.custom ? (
              <div className="product-inquiry">
                <p className="product-inquiry-price">Preis nach Absprache</p>
                <p>Größe und Perlen nach Wunsch · <Link href="/armbandgroesse/">Größenhilfe</Link></p>
                <Link className="v2-text-link" href="/kontakt/">Wunscharmband anfragen</Link>
              </div>
            ) : null}
            {!product.custom && product.salesEnabled ? (
              <ShopBuyNow key={product.productId} productId={product.productId} structuredProduct={structuredProduct}
                compactPurchase={compactPurchase} measurements={measurements}
                offerPolicies={structuredProduct ? merchantOfferPolicies() : undefined}>
                <ProductShippingSummary />
              </ShopBuyNow>
            ) : null}
            {!product.custom && !product.salesEnabled ? (
              <>
                {structuredProduct ? <JsonLd data={structuredProduct} /> : null}
                <div className="product-offline">
                  <p className="shop-price">{money(product.priceMinor)}</p>
                  <p className="product-status product-status--sold">Nicht verfügbar</p>
                </div>
                {measurements}
              </>
            ) : null}
            <ProductDescription product={product} />
            <dl className="product-detail-facts">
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
                <dt>Artikelnummer</dt>
                <dd>{product.sku}</dd>
              </div>
            </dl>

            {product.notices.length > 0 ? (
              <section className="product-notices" aria-label="Produkthinweise">
                <h2>Hinweise zu Natursteinen</h2>
                {product.notices.map((notice) => <p key={notice}>{notice}</p>)}
              </section>
            ) : null}

            <ul className="product-guide-links">
              {matchingProduct ? (
                <li>
                  <Link className="v2-text-link product-matching-set-link" href={productHref(matchingProduct)} prefetch={false}>
                    {matchingLink?.label ?? `Zum ${productDetailTitle(matchingProduct)}`}
                  </Link>
                </li>
              ) : null}
              <li><Link className="v2-text-link" href="/material-pflege/">Hinweise zu Material &amp; Pflege</Link></li>
            </ul>
          </div>
        </article>
        {similarProducts.length > 0 ? (
          <section className="content-shell product-related" aria-labelledby="related-title">
            <h2 id="related-title">Ähnliche Armbänder</h2>
            <ul className="related-grid">
              {similarProducts.map(({ candidate }) => (
                <li key={candidate.sku}>
                  <Link href={productHref(candidate)} prefetch={false}>
                    <RelatedPhoto product={candidate} />
                    <span>{candidate.publicTitle}</span>
                    <strong>{money(candidate.priceMinor)}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
