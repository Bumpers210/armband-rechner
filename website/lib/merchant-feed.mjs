import { fileURLToPath } from "node:url";
import { minorPrice, validatedLiveProduct } from "./live-product-offer.mjs";
import { isInquiryProduct, withProductEditorial } from "./product-editorial.mjs";
import { loadPublicProductsV2 } from "./public-products-v2.mjs";

const site = "https://www.carmaja-perlen.de";
const shopApi = "https://api.carmaja-perlen.de";
const brand = "Carmaja-Perlen";
const maxConcurrentOffers = 4;
const offersPerRequest = 24;
const structuredTitlePilot = new Set(["CP-2026-0025", "CP-2026-0028"]);
const xmlEntities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const merchantCatalogFilename = "merchant-catalog.json";

export function loadMerchantCatalog() {
  const productsFile = fileURLToPath(new URL("../content/products.json", import.meta.url));
  const imageDirectory = fileURLToPath(new URL("../public/images/products", import.meta.url));
  return loadPublicProductsV2(productsFile, imageDirectory).products.map(withProductEditorial);
}

async function fetchShopData(url, fetchResponse) {
  const response = await fetchResponse(url, {
    headers: { Accept: "application/json", Origin: site },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`Shop-API: HTTP ${response.status}`);
  }
  return response.json();
}

export async function fetchMerchantOffer(productId, fetchResponse = fetch) {
  return (await fetchShopData(`${shopApi}/shop/v3/products/${encodeURIComponent(productId)}`, fetchResponse)).product;
}

async function fetchMerchantOffers(ids) {
  const query = new URLSearchParams({ ids: ids.join(",") });
  const { products } = await fetchShopData(`${shopApi}/shop/v3/product-offers?${query}`, fetch);
  if (!Array.isArray(products) || products.length !== ids.length) throw new Error("Unvollständige Shop-Angebote.");
  const byId = new Map(products.map((offer) => [offer?.productId, offer]));
  return ids.map((id) => byId.get(id));
}

function xmlText(value) {
  return value
    // Keep only XML 1.0 characters, including supplementary Unicode planes.
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/[&<>"']/g, (character) => xmlEntities[character]);
}

function catalogItem(product) {
  const image = product.images.find((candidate) => candidate.isMain) ?? product.images[0];
  if (!image) throw new Error(`Kein Hauptbild für ${product.sku}`);

  const description = [
    `${product.publicTitle} von ${brand}.`,
    product.displaySize && `Armbandumfang: ${product.displaySize}.`,
    product.metalElements.length > 0 && `Metallelemente: ${product.metalElements.join(", ")}.`,
  ].filter(Boolean).join(" ");
  return {
    sku: product.sku,
    productId: product.productId,
    slug: product.slug,
    title: product.publicTitle,
    ...(structuredTitlePilot.has(product.sku) && product.detailTitle
      ? { structuredTitle: product.detailTitle } : {}),
    description,
    image: image.src,
  };
}

export function merchantCatalogProjection(products) {
  const catalog = products.filter((product) =>
    product.salesEnabled && !product.custom && !isInquiryProduct(product));
  if (new Set(catalog.map((product) => product.sku)).size !== catalog.length) {
    throw new Error("Der Produktfeed benötigt eindeutige Artikelnummern.");
  }
  if (new Set(catalog.map((product) => product.productId)).size !== catalog.length) {
    throw new Error("Der Produktfeed benötigt eindeutige Produkt-IDs.");
  }
  return { version: 1, products: catalog.map(catalogItem) };
}

function renderItem(product, offer) {
  const attributes = {
    id: product.sku,
    title: product.title,
    description: product.description,
    link: `${site}/armbaender/${product.slug}/`,
    image_link: `${site}${product.image}`,
    brand,
    condition: "new",
    availability: offer.available ? "in_stock" : "out_of_stock",
    price: `${minorPrice(offer.priceMinor)} EUR`,
  };
  const fields = Object.entries(attributes)
    .map(([name, value]) => {
      if (name === "title" && product.structuredTitle) {
        return "      <g:structured_title><g:digital_source_type>trained_algorithmic_media</g:digital_source_type>"
          + `<g:content>${xmlText(product.structuredTitle)}</g:content></g:structured_title>`;
      }
      return `      <g:${name}>${xmlText(value)}</g:${name}>`;
    });
  return ["    <item>", ...fields, "    </item>"].join("\n");
}

export async function buildMerchantFeed(products, loadOffer) {
  const { products: catalog } = merchantCatalogProjection(products);
  if (!catalog.length) throw new Error("Der Produktfeed benötigt einen nichtleeren Katalog.");

  const items = [];
  const batchSize = loadOffer ? maxConcurrentOffers : offersPerRequest;
  for (let start = 0; start < catalog.length; start += batchSize) {
    const batch = catalog.slice(start, start + batchSize);
    const ids = batch.map((product) => product.productId);
    const offers = loadOffer ? await Promise.all(ids.map((id) => loadOffer(id))) : await fetchMerchantOffers(ids);
    for (const [index, product] of batch.entries()) {
      const offer = validatedLiveProduct(offers[index], product.productId);
      if (!offer) throw new Error(`Ungültiges Shop-Angebot für ${product.sku}`);
      items.push(renderItem(product, offer));
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${brand}</title>`,
    `    <link>${site}/armbaender/</link>`,
    "    <description>Kaufartikel von Carmaja-Perlen</description>",
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
