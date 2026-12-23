import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import assertDeep from "node:assert/strict";
import sharp from "sharp";

import { merchantCatalogFilename, merchantCatalogProjection } from "../lib/merchant-feed.mjs";
import { isInquiryProduct, withProductEditorial } from "../lib/product-editorial.mjs";
import { verifyInquiry } from "./verify-inquiry.mjs";
import { loadPublicProductsV2 } from "../lib/public-products-v2.mjs";

const projectRoot = process.cwd();
const outputDirectory = path.join(projectRoot, "out");
const siteUrl = "https://www.carmaja-perlen.de/";
const braceletLabel = "Handgefertigte Armbänder aus Natursteinen";
const pageTitle = `${braceletLabel} | Carmaja-Perlen`;
const pageDescription =
  `${braceletLabel} wie Rosenquarz, Amazonit und Achat. Entdecke die Farben und Muster der Steine bei Carmaja-Perlen.`;
const heroUrl = `${siteUrl}images/bracelets/hero-dunkelrot-braun-holz.jpg`;
const fixtureMode = process.env.CARMAJA_TEST_FIXTURES === "true";
const productsFile = fixtureMode && process.env.CARMAJA_PRODUCTS_FILE
  ? path.resolve(process.env.CARMAJA_PRODUCTS_FILE)
  : path.join(projectRoot, "content", "products.json");
const productImagesDirectory = fixtureMode && process.env.CARMAJA_PRODUCT_IMAGES_DIR
  ? path.resolve(process.env.CARMAJA_PRODUCT_IMAGES_DIR)
  : path.join(projectRoot, "public", "images", "products");

if (!fixtureMode && (process.env.CARMAJA_PRODUCTS_FILE || process.env.CARMAJA_PRODUCT_IMAGES_DIR)) {
  throw new Error("Alternative Produktquellen sind im Produktionsbuild gesperrt.");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function readOutputFile(relativePath) {
  return readFile(path.join(outputDirectory, relativePath), "utf8");
}

async function outputPathExists(relativePath) {
  try {
    await access(path.join(outputDirectory, relativePath));
    return true;
  } catch {
    return false;
  }
}

function readHead(html) {
  const match = html.match(/<head>([\s\S]*?)<\/head>/);
  assert(match, "Ein HTML-Dokument enthält keinen auswertbaren head.");
  return match[1];
}

const requiredFiles = [
  "index.html",
  "impressum/index.html",
  "datenschutz/index.html",
  "robots.txt",
  "sitemap.xml",
  "armbaender/index.html",
  "icon.svg",
  ".htaccess",
  "click.php",
  "statistik/index.php",
  "statistik/.htaccess.example",
  "private-data/.htaccess",
  "_internal/.htaccess",
  ".htaccess.publish.example",
];

for (const relativePath of requiredFiles) {
  await access(path.join(outputDirectory, relativePath));
}

const rootHtml = await readOutputFile("index.html");
const contactHtml = await readOutputFile("kontakt/index.html");
const imprintHtml = await readOutputFile("impressum/index.html");
const privacyHtml = await readOutputFile("datenschutz/index.html");
const rootHead = readHead(rootHtml);
const imprintHead = readHead(imprintHtml);
const privacyHead = readHead(privacyHtml);
const robotsText = await readOutputFile("robots.txt");
const sitemapXml = await readOutputFile("sitemap.xml");
const rootApacheRules = await readOutputFile(".htaccess");
const publishApacheRules = await readOutputFile(".htaccess.publish.example");
const clickPhp = await readOutputFile("click.php");
const dashboardPhp = await readOutputFile("statistik/index.php");
const privateDataRules = await readOutputFile("private-data/.htaccess");
const productsJson = loadPublicProductsV2(productsFile, productImagesDirectory);
const merchantCatalog = JSON.parse(await readOutputFile(merchantCatalogFilename));
assertDeep.deepEqual(merchantCatalog, merchantCatalogProjection(productsJson.products.map(withProductEditorial)));
for (const product of merchantCatalog.products) {
  assert(!isInquiryProduct(product), "Anfrageartikel im Händlerkatalog: " + product.sku);
  assert(sitemapXml.includes(`<loc>${siteUrl}armbaender/${product.slug}/</loc>`),
    `Feed-Produkt fehlt in der Sitemap: ${product.sku}`);
  await access(path.join(outputDirectory, "armbaender", product.slug, "index.html"));
  await access(path.join(outputDirectory, product.image.slice(1)));
}

assert(
  rootHtml.includes("v2-page") &&
    rootHtml.includes(`class="v2-footer-tagline">${braceletLabel}</p>`) &&
    rootHtml.includes(`<p>${braceletLabel}. Welcher Farbton passt zu dir?</p>`),
  "Die freigegebene Gestaltung fehlt in out/index.html.",
);
assert(
  !rootHead.includes("noindex") &&
    !rootHead.includes("nofollow") &&
    !rootHead.includes("noimageindex") &&
    !rootHead.includes("nocache"),
  "Die Hauptseite enthält noch eine Veröffentlichungssperre.",
);
assert(
  rootHead.includes(`<title>${pageTitle}</title>`),
  "Der veröffentlichte Seitentitel ist nicht korrekt.",
);
assert(
  rootHead.includes(
    `<meta name="description" content="${pageDescription}"/>`,
  ),
  "Die veröffentlichte Meta-Beschreibung ist nicht korrekt.",
);
assert(
  rootHead.includes(`<link rel="canonical" href="${siteUrl}"/>`),
  "Der Canonical-Link verweist nicht exakt auf die Hauptadresse.",
);

const requiredSocialMetadata = [
  '<meta property="og:type" content="website"/>',
  '<meta property="og:locale" content="de_DE"/>',
  `<meta property="og:url" content="${siteUrl}"/>`,
  '<meta property="og:site_name" content="Carmaja-Perlen"/>',
  `<meta property="og:title" content="${pageTitle}"/>`,
  `<meta property="og:description" content="${pageDescription}"/>`,
  `<meta property="og:image" content="${heroUrl}"/>`,
  '<meta name="twitter:card" content="summary_large_image"/>',
  `<meta name="twitter:title" content="${pageTitle}"/>`,
  `<meta name="twitter:description" content="${pageDescription}"/>`,
  `<meta name="twitter:image" content="${heroUrl}"/>`,
];

for (const metadataTag of requiredSocialMetadata) {
  assert(
    rootHead.includes(metadataTag),
    `Social-Metadata fehlt: ${metadataTag}`,
  );
}

assert(
  rootHead.includes('rel="icon"') && rootHead.includes("/icon.svg"),
  "Das SVG-Favicon ist nicht mit der Hauptseite verknüpft.",
);

const jsonLdMatch = rootHtml.match(
  /<script\b(?=[^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/,
);
assert(jsonLdMatch, "Organization-JSON-LD fehlt in out/index.html.");

const organization = JSON.parse(jsonLdMatch[1]);
assert(
  organization["@context"] === "https://schema.org" &&
    organization["@type"] === "Organization" &&
    organization.name === "Carmaja-Perlen" &&
    organization.legalName === "Carolin Buchner" &&
    organization.url === siteUrl &&
    organization.email === "kontakt@carmaja-perlen.de" &&
    organization.address?.["@type"] === "PostalAddress" &&
    organization.address.streetAddress === "Bubenheim 170" &&
    organization.address.postalCode === "91757" &&
    organization.address.addressLocality === "Treuchtlingen" &&
    organization.address.addressCountry === "DE" &&
    Array.isArray(organization.sameAs) &&
    organization.sameAs.length === 1 &&
    organization.sameAs.includes(
      "https://www.instagram.com/carmaja_perlen/",
    ) &&
    !("logo" in organization),
  "Das Organization-JSON-LD ist unvollständig oder enthält unerlaubte Angaben.",
);

const robotsLines = robotsText
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

for (const requiredLine of [
  "User-Agent: *",
  "Allow: /",
  "Disallow: /statistik/",
  "Disallow: /click.php",
  "Disallow: /api/",
  "Disallow: /_internal/",
  `Sitemap: ${siteUrl}sitemap.xml`,
  "Host: www.carmaja-perlen.de",
]) {
  assert(robotsLines.includes(requiredLine), `robots.txt fehlt: ${requiredLine}`);
}

assert(
  !robotsLines.some((line) => line === "Disallow: /"),
  "robots.txt blockiert weiterhin die gesamte Website.",
);
assert(
  !robotsText.includes("/impressum") && !robotsText.includes("/datenschutz"),
  "robots.txt darf die Rechteseiten nicht blockieren.",
);

const sitemapLocations = [
  ...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g),
].map((match) => match[1]);

const products = Array.isArray(productsJson.products)
  ? productsJson.products
  : [];
const publishedProducts = products;
const unavailableProducts = products.filter((product) => !product.salesEnabled);
const publicProductsPayload = JSON.stringify(productsJson).toLowerCase();
for (const forbiddenProductField of [
  "saleprice",
  "verkaufspreis",
  "materialcosts",
  "materialkosten",
  "laborcosts",
  "hourlyrate",
  "markuppercent",
]) {
  assert(
    !publicProductsPayload.includes(forbiddenProductField),
    `Öffentliche Produktdaten enthalten interne Kalkulationsdaten: ${forbiddenProductField}`,
  );
}
const expectedSitemapLocations = [
  siteUrl,
  `${siteUrl}armbaender/`,
  `${siteUrl}ueber-mich/`,
  `${siteUrl}material-pflege/`,
  `${siteUrl}armbandgroesse/`,
  `${siteUrl}kontakt/`,
  ...publishedProducts.map(
    (product) => `${siteUrl}armbaender/${product.slug}/`,
  ),
];

assert(
  sitemapLocations.length === expectedSitemapLocations.length &&
    expectedSitemapLocations.every((location) =>
      sitemapLocations.includes(location),
    ),
  "Die Sitemap enthält nicht exakt die freigegebenen öffentlichen Produktseiten.",
);

const sunstone = productsJson.products.find(product =>
  product.sku === "CP-2026-0021" && product.slug === "cp-2026-0021-sonnenstein-armband" &&
  sitemapLocations.includes(`${siteUrl}armbaender/${product.slug}/`));
const heroHref = sunstone ? `/armbaender/${sunstone.slug}/` : "/armbaender/";
assert([...rootHtml.matchAll(/<a\b[^>]*>/g)].some(([link]) =>
  link.includes('class="boho-collage"') && link.includes(`href="${heroHref}"`)),
  "Titelbild muss zum Sonnenstein-Einzelarmband oder zur Übersicht führen.");
assert(!rootHtml.includes("sonnenstein-im-detail") && !rootHtml.includes("advent-stillleben"),
  "Testansicht oder Adventsmotiv im öffentlichen Einstieg.");
const sitemapTitles = new Set();
for (const location of sitemapLocations) {
  const pathname = new URL(location).pathname;
  const html = await readOutputFile(`${pathname.slice(1)}index.html`);
  const head = readHead(html);
  assert(html.includes('data-design="modern-boho"') &&
    html.includes(`class="v2-footer-tagline">${braceletLabel}</p>`) &&
    !html.includes("Eine schöne Adventszeit"),
    `Seitenrahmen oder Bezeichnung fehlt: ${pathname}`);
  const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
  assert(title && !sitemapTitles.has(title), `Fehlender oder doppelter Titel: ${pathname}`);
  sitemapTitles.add(title);
  assert(head.includes(`<link rel="canonical" href="${location}"/>`) &&
    !/name="robots" content="[^"]*\bnoindex\b/i.test(head) &&
    [...html.matchAll(/<h1(?:\s|>)/g)].length === 1,
  `Sitemap-Seite hat ungültigen Canonical, Robots-Metadaten oder H1: ${pathname}`);
}

for (const route of ["admin", "artikelverwaltung", "warenkorb", "shop/cancel", "shop/error", "shop/success"]) {
  const head = readHead(await readOutputFile(`${route}/index.html`));
  assert(/name="robots" content="[^"]*\bnoindex\b/i.test(head) &&
    !head.includes(`<link rel="canonical" href="${siteUrl}"/>`) &&
    !sitemapLocations.includes(`${siteUrl}${route}/`),
  `Interne Shoproute ist nicht korrekt von der Suche ausgeschlossen: ${route}`);
}

assert(
  imprintHead.includes("<title>Impressum | Carmaja-Perlen</title>") &&
    imprintHead.includes('name="robots" content="noindex, follow"') &&
    !imprintHead.includes("nofollow"),
  "Die Robots-Metadaten des Impressums sind nicht korrekt.",
);
assert(
  privacyHead.includes("<title>Datenschutz | Carmaja-Perlen</title>") &&
    privacyHead.includes('name="robots" content="noindex, follow"') &&
    !privacyHead.includes("nofollow"),
  "Die Robots-Metadaten der Datenschutzerklärung sind nicht korrekt.",
);
assert(
  !sitemapXml.includes("/impressum") &&
    !sitemapXml.includes("/datenschutz") &&
    !sitemapXml.includes("/statistik"),
  "Die Sitemap enthält eine ausgeschlossene Route.",
);

assert(
  contactHtml.includes("mailto:kontakt@carmaja-perlen.de") &&
    imprintHtml.includes("mailto:kontakt@carmaja-perlen.de") &&
    privacyHtml.includes("mailto:kontakt@carmaja-perlen.de"),
  "Kontakt- und Rechtstextseiten benötigen den freigegebenen mailto-Link.",
);
assert(
  privacyHtml.includes("1. Verantwortlicher") &&
    privacyHtml.includes("3. Zahlung, E-Mail und Versand") &&
    privacyHtml.includes("7. Ihre Rechte") &&
    privacyHtml.includes("Stripe") &&
    privacyHtml.includes("Brevo"),
  "Die freigegebene v3-Datenschutzerklärung fehlt im Export.",
);

const expectedTrackedLinks = [
  "/click.php?target=instagram&amp;position=footer",
];

for (const trackedLink of expectedTrackedLinks) {
  assert(rootHtml.includes(trackedLink), `Tracking-Link fehlt: ${trackedLink}`);
}

const productsOverviewHtml = await readOutputFile("armbaender/index.html");
assert(
  productsOverviewHtml.includes(`<h1>${braceletLabel}</h1>`) &&
    !productsOverviewHtml.toLowerCase().includes("verkaufspreis") &&
    !productsOverviewHtml.toLowerCase().includes("materialkosten"),
  "Die Produktübersicht fehlt oder zeigt interne Preis-/Kalkulationsdaten.",
);
const hasBraceletSets = publishedProducts.some((product) => product.slug.endsWith("-set"));
const sizeGuideHtml = await readOutputFile("armbandgroesse/index.html");
const careGuideHtml = await readOutputFile("material-pflege/index.html");
assert(
  rootHtml.includes('href="/armbaender/#armband-sets"') === hasBraceletSets &&
    productsOverviewHtml.includes('id="armband-sets"') === hasBraceletSets &&
    sizeGuideHtml.includes('href="/armbaender/#armband-sets"') === hasBraceletSets,
  "Der Link zu den Armband-Sets und sein Sprungziel müssen zum Katalog passen.",
);
assert(/<a\b[^>]*\bhref="\/armbandgroesse\/"[^>]*>Welche Größe passt mir\?<\/a>/u.test(productsOverviewHtml) &&
  careGuideHtml.includes('href="/armbaender/"') &&
  careGuideHtml.includes(`${braceletLabel} ansehen`),
  "Die Beratungsseiten müssen mit den kaufbezogenen Einstiegen verknüpft sein.");

for (const product of publishedProducts.map(withProductEditorial)) {
  const detailHtml = await readOutputFile(`armbaender/${product.slug}/index.html`);
  const card = [...productsOverviewHtml.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)]
    .map((match) => match[0]).find((entry) => entry.includes(`href="/armbaender/${product.slug}/"`));
  if (isInquiryProduct(product)) verifyInquiry(product, card, detailHtml);
  const priceLabel = product.custom ? "Preis nach Absprache"
    : new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(product.priceMinor / 100);
  assert(card?.includes(`<p class="product-card-price">${priceLabel}</p>`),
    `Öffentlicher Katalogpreis oder Anfragehinweis fehlt: ${product.slug}`);
  const detailLink = card.match(/<a\b[^>]*class="v2-text-link product-card-detail-link"[^>]*>[^<]*<\/a>/g) ?? [];
  const label = product.custom ? "Wunscharmband ansehen" : product.slug.endsWith("-set") ? "Set ansehen" : "Armband ansehen";
  assert(detailLink.length === 1 && detailLink[0].includes(`href="/armbaender/${product.slug}/"`) &&
    detailLink[0].endsWith(`>${label}</a>`), `Kataloglink fehlt oder hat ein falsches Ziel: ${product.slug}`);
  if (product.seoTitle) {
    assert(detailHtml.includes(`<title>${product.seoTitle} | Carmaja-Perlen</title>`) &&
      detailHtml.includes(`<h1>${product.detailTitle ?? product.publicTitle}</h1>`),
      `SEO-Titel oder Produktüberschrift stimmt nicht: ${product.slug}`);
  }
  if (product.custom) {
    assert(detailHtml.includes("Preis nach Absprache") && detailHtml.includes("Wunscharmband anfragen")
      && !detailHtml.includes('class="shop-buy-now"') && !detailHtml.includes('cmj-offer-seed-')
      && !detailHtml.includes("Nicht verfügbar") && !detailHtml.includes("Vorübergehend nicht verfügbar"),
    `Anfrageartikel darf keinen Kaufbereich oder Ausverkauftstatus enthalten: ${product.slug}`);
  } else if (product.salesEnabled) {
    assert(detailHtml.includes('class="product-shipping-summary"') && detailHtml.includes("nach endgültiger Zahlungsbestätigung"),
      `Versandhinweis am Kaufbereich fehlt: ${product.slug}`);
  }

  assert(
    productsOverviewHtml.includes(`href="/armbaender/${product.slug}/"`),
    `Veröffentlichtes Produkt fehlt in der Übersicht: ${product.slug}`,
  );
  assert(
    detailHtml.includes(product.publicTitle) &&
      detailHtml.includes(`data-product-id="${product.productId}"`) &&
      detailHtml.includes(`data-product-version="${product.productVersion}"`) &&
      !detailHtml.toLowerCase().includes("verkaufspreis") &&
      !detailHtml.toLowerCase().includes("materialkosten"),
    `Die veröffentlichte Produktdetailseite ist unvollständig: ${product.slug}`,
  );
  assert(
    readHead(detailHtml).includes('name="robots" content="index, follow"'),
    `Veröffentlichte Produktdetailseite muss indexierbar sein: ${product.slug}`,
  );
  const structuredData = [...detailHtml.matchAll(/<script\b(?=[^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, data]) => JSON.parse(data));
  const schema = structuredData.find((data) => data["@type"] === "Product");
  const breadcrumbs = structuredData.find((data) => data["@type"] === "BreadcrumbList");
  const url = `${siteUrl}armbaender/${product.slug}/`;
  if (product.custom) {
    const page = structuredData.find((data) => data["@type"] === "WebPage");
    assert(!schema && page?.name === product.publicTitle && page["@id"] === `${url}#webpage` &&
      page.url === url && page.description &&
      !["sku", "brand", "offers", "review", "aggregateRating"].some((key) => key in page) &&
      JSON.stringify(page.image) === JSON.stringify(product.images.map((image) => new URL(image.src, siteUrl).href)),
    `WebPage-JSON-LD fehlt oder Anfrageartikel enthält Produkt-/Angebotsdaten: ${product.slug}`);
  } else {
    assert(schema?.name === (product.detailTitle ?? product.publicTitle) && schema.sku === product.sku &&
      schema.url === url && schema.description && !("offers" in schema) &&
      JSON.stringify(schema.image) === JSON.stringify(product.images.map((image) => new URL(image.src, siteUrl).href)),
    `Product-JSON-LD fehlt oder enthält unbelegte Angaben: ${product.slug}`);
  }
  assert(breadcrumbs?.itemListElement?.length === 3 &&
    breadcrumbs.itemListElement[2].item === url &&
    detailHtml.includes('href="/armbandgroesse/"'),
  `Brotkrumennavigation oder Größenhilfe fehlt: ${product.slug}`);
  for (const image of product.images) {
    await access(path.join(outputDirectory, image.src.slice(1)));
  }
}

for (const product of unavailableProducts.map(withProductEditorial).filter((product) => !product.custom)) {
  const detailHtml = await readOutputFile(`armbaender/${product.slug}/index.html`);
  const productCard = [...productsOverviewHtml.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)]
    .map((match) => match[0])
    .find((card) => card.includes(`href="/armbaender/${product.slug}/"`));

  assert(
    productCard?.includes("Nicht verfügbar") &&
      detailHtml.includes("Nicht verfügbar") &&
      !detailHtml.includes('class="shop-buy-now"') &&
      !detailHtml.includes("In den Warenkorb"),
    `Nicht verfügbare Produkte müssen sichtbar, aber ohne Kaufmöglichkeit sein: ${product.slug}`,
  );
}

const expectedLegacyRedirect =
  "RewriteRule ^(?:v2|verspielt)/?$ https://www.carmaja-perlen.de/ [R=301,L,NE,QSD]";
const expectedCanonicalRedirect =
  "RewriteRule ^ https://www.carmaja-perlen.de%{REQUEST_URI} [R=301,L,NE]";

for (const [name, rules] of [
  ["produktive .htaccess", rootApacheRules],
  ["Veröffentlichungsvorlage", publishApacheRules],
]) {
  assert(
    rules.includes("Options -Indexes") &&
      rules.includes(expectedLegacyRedirect) &&
      rules.includes("RewriteCond %{HTTPS} !=on [OR]") &&
      rules.includes(
        "RewriteCond %{HTTP_HOST} !^www\\.carmaja-perlen\\.de$ [NC]",
      ) &&
      rules.includes(expectedCanonicalRedirect),
    `${name} enthält nicht alle produktiven Weiterleitungsregeln.`,
  );
}

assert(
  clickPhp.includes("'instagram' =>") &&
    !clickPhp.toLowerCase().includes("vinted") &&
    clickPhp.includes("http_response_code(400)") &&
    clickPhp.includes("in_array($position, CARMAJA_POSITIONS, true)") &&
    clickPhp.includes("header('Location: ' . $targetUrls[$target], true, 302)"),
  "Der Klick-Endpunkt erfüllt die statischen Whitelist-Prüfungen nicht.",
);
assert(
  dashboardPhp.includes("REMOTE_USER") &&
    dashboardPhp.includes("http_response_code(403)"),
  "Das Dashboard benötigt die zusätzliche serverseitige Authentifizierungssperre.",
);
assert(
  privateDataRules.includes("Require all denied"),
  "Das Fallback-Datenverzeichnis ist nicht vollständig gesperrt.",
);

const imageDirectory = path.join(outputDirectory, "images", "bracelets");
const originalsDirectory = path.join(projectRoot, "public", "images", "bracelets");
const originals = await readdir(originalsDirectory);
const workshopWidths = [480, 960];
assert(originals.length === 8, "Es werden acht Originalbilder erwartet.");
assertDeep.deepEqual((await readdir(imageDirectory)).sort(),
  [...originals, ...workshopWidths.map(width => `werkstatt-${width}.webp`)].sort());
for (const name of originals) {
  const original = await readFile(path.join(originalsDirectory, name));
  assert(original.equals(await readFile(path.join(imageDirectory, name))), `Geändertes Originalbild: ${name}`);
}
for (const width of workshopWidths) {
  const name = `werkstatt-${width}.webp`;
  const meta = await sharp(path.join(imageDirectory, name)).metadata();
  assert(meta.format === "webp" && meta.width === width &&
    rootHtml.includes(`/images/bracelets/${name} ${width}w`), `Werkstattvorschau fehlt oder ist ungültig: ${name}`);
}

const forbiddenTrackingTokens = [
  "googletagmanager",
  "google-analytics",
  "connect.facebook",
  "document.cookie",
  "localStorage",
  "sessionStorage",
];
const combinedOutput = `${rootHtml}\n${clickPhp}\n${dashboardPhp}`;

for (const token of forbiddenTrackingTokens) {
  assert(
    !combinedOutput.toLowerCase().includes(token.toLowerCase()),
    `Unzulässiges Tracking-Token gefunden: ${token}`,
  );
}

async function findPasswordFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const matches = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      matches.push(...(await findPasswordFiles(entryPath)));
    } else if (entry.name === ".htpasswd") {
      matches.push(entryPath);
    }
  }

  return matches;
}

assert(
  (await findPasswordFiles(outputDirectory)).length === 0,
  "Eine .htpasswd darf nicht im Export enthalten sein.",
);
assert(
  !(await outputPathExists("api/index.php")) &&
    !(await outputPathExists("api/.htaccess")) &&
    !(await outputPathExists("_internal/product-api.php")),
  "Die getrennte Test-API darf nicht in den öffentlichen Website-Export gelangen.",
);
assert(
  !(await outputPathExists("v2")) &&
    !(await outputPathExists("verspielt")),
  "Eine frühere Designroute wurde weiterhin exportiert.",
);

console.log("Static export verification passed.");
