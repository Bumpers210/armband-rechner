import editorial from "../content/product-editorial.json" with { type: "json" };
import inquiries from "../content/inquiry-products.json" with { type: "json" };

// Business policy survives a republish, even if all editorial overrides expire.
const inquiryIds = new Set(Object.values(inquiries).map((id) => id.toLowerCase()));
export function isInquiryProduct({ sku, productId }) {
  return Object.hasOwn(inquiries, sku) || inquiryIds.has(productId?.toLowerCase());
}

export function withProductEditorial(product) {
  const edited = applyReviewedCopy(product);
  if (!isInquiryProduct(product)) return edited;

  const { priceMinor: _price, currency: _currency, ...inquiry } = edited;
  return {
    ...inquiry, custom: true, salesEnabled: false,
    displaySize: "Nach Absprache", displayPearlSize: "Nach Absprache",
  };
}

function applyReviewedCopy(product) {
  const entry = editorial[product.sku];
  // New app publications take precedence over copy reviewed against older data and photos.
  if (!entry || entry.sourceHash !== product.sourceHash) return product;

  // Keep the author's original copy and rich formatting from this publication.
  const correctSpelling = (text) => (entry.spelling ?? []).reduce(
    (result, [from, to]) => result.replaceAll(from, to),
    text.replaceAll("bei jedem Armband und ein", "bei jedem Armband um ein"),
  );
  const document = product.descriptionDocument;

  return {
    ...product,
    publicTitle: entry.title,
    catalogLinkText: entry.catalogLinkText,
    detailTitle: entry.detailTitle,
    seoTitle: entry.seoTitle,
    metaDescription: entry.metaDescription,
    descriptionTitle: correctSpelling(product.publicTitle),
    description: correctSpelling(product.description),
    descriptionDocument: document && {
      ...document,
      blocks: document.blocks.map((block) => ({
        ...block,
        spans: block.spans.map((span) => ({ ...span, text: correctSpelling(span.text) })),
      })),
    },
    materials: entry.materials ?? product.materials,
    metalElements: entry.metalElements ?? product.metalElements,
    displaySize: entry.displaySize ?? product.displaySize,
    displayPearlSize: entry.displayPearlSize ?? product.displayPearlSize,
    images: product.images.map((image, index) => ({
      ...image,
      alt: entry.alts[index] ?? image.alt,
    })),
  };
}
