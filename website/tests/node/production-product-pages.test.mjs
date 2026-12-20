import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { withProductEditorial } from "../../lib/product-editorial.mjs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import {orderCatalog} from '../../lib/product-catalog-order.mjs';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const websiteDirectory = path.resolve(testDirectory, "..", "..");

async function source(relativePath) {
  return readFile(path.join(websiteDirectory, relativePath), "utf8");
}

test("oeffentliche Routen trennen Veroeffentlichung von Verkaufsfreigabe", async () => {
  const products = await source("content/products.ts");
  const overview = await source("app/armbaender/page.tsx");
  const detail = await source("app/armbaender/[slug]/page.tsx");
  const sitemap = await source("app/sitemap.ts");

  assert.match(products, /loadPublicProductsV2/);
  assert.doesNotMatch(products, /product\.salesEnabled/);
  assert.doesNotMatch(products, /product\.status/);
  assert.match(overview, /visibleProducts/);
  assert.match(detail, /detailProducts/);
  assert.match(detail, /notFound\(\)/);
  assert.match(detail, /!product\.salesEnabled/);
  assert.match(detail, /product\.salesEnabled\s*\?\s*\(\s*<ShopBuyNow/);
  assert.match(detail, /index: false/);
  assert.match(sitemap, /visibleProducts/);
});

async function evaluateModule(relativePath, dependencies, environment = {}) {
  const { outputText } = ts.transpileModule(await source(relativePath), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    URL,
    process: { cwd: () => websiteDirectory, env: environment },
    require(name) {
      assert.ok(name in dependencies, `Unerwartete Abhängigkeit: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

for (const target of ["production", "test"]) {
  test(`${target}: manuelle Reihenfolge erreicht Übersicht und Sitemap ohne Verkaufsaktivierung`, async () => {
    const a = '99999999-9999-4999-8999-999999999991';
    const b = '99999999-9999-4999-8999-999999999992';
    const projected = [
      {productId:a, slug:'first', salesEnabled:false, updatedAt:'2026-11-01T00:00:00Z'},
      {productId:b, slug:'second', salesEnabled:false, updatedAt:'2026-11-16T00:00:00Z'},
    ];
    const products = await evaluateModule('content/products.ts', {
      'node:path':path,
      '@/lib/product-editorial.mjs':{withProductEditorial},
      '@/lib/product-catalog-order.mjs':{orderCatalog, loadCatalogOrder:()=>({version:1,productIds:[a,b]})},
      '@/lib/public-products-v2.mjs':{loadPublicProductsV2:()=>({products:projected})},
      '@/lib/product-image-previews.mjs':{withProductPreviews:p=>p},
    }, {CARMAJA_SITE_TARGET:target});
    assert.deepEqual(Array.from(products.visibleProducts, p=>p.productId),[a,b]);
    assert.equal(products.visibleProducts.every(p=>p.salesEnabled===false),true);
    const sitemap=await evaluateModule('app/sitemap.ts',{
      '@/config/site-target':{siteTarget:{isTest:target==='test'}},
      '@/content/products':products,
      '@/content/site-content':{siteContent:{metadata:{siteUrl:'https://example.invalid'}}},
    });
    assert.deepEqual(Array.from(sitemap.default().filter(e=>e.lastModified && e.url.startsWith('https://example.invalid/armbaender/') && e.url !== 'https://example.invalid/armbaender/'),e=>e.url),
      ['https://example.invalid/armbaender/first/','https://example.invalid/armbaender/second/']);
  });
  test(`${target}: veröffentlichte Produkte ohne Verkaufsfreigabe bleiben in Übersicht und Sitemap`, async () => {
    const projected = Object.freeze([
      Object.freeze({ productId: "published-enabled", slug: "enabled", salesEnabled: true, updatedAt: "2026-11-01T00:00:00Z" }),
      Object.freeze({ productId: "published-disabled", slug: "disabled", salesEnabled: false, updatedAt: "2026-11-15T00:00:00Z" }),
    ]);
    const before = JSON.stringify(projected);
    const products = await evaluateModule("content/products.ts", {
      "node:path": path,
      "@/lib/product-editorial.mjs": { withProductEditorial },
      "@/lib/product-catalog-order.mjs": {orderCatalog, loadCatalogOrder: () => ({version: 1, productIds: null})},
      "@/lib/public-products-v2.mjs": { loadPublicProductsV2: () => ({ products: projected }) },
      "@/lib/product-image-previews.mjs": { withProductPreviews: (product) => product },
    }, { CARMAJA_SITE_TARGET: target });
    assert.deepEqual(Array.from(products.visibleProducts, (product) => product.productId),
      ["published-disabled", "published-enabled"]);
    assert.equal(products.findDetailProduct("disabled").salesEnabled, false);
    assert.equal(products.findDetailProduct("unpublished"), undefined);
    assert.equal(products.findDetailProduct("archived"), undefined);
    assert.equal(JSON.stringify(projected), before);

    const baseUrl = target === "test" ? "https://test.carmaja-perlen.de" : "https://www.carmaja-perlen.de";
    const sitemap = await evaluateModule("app/sitemap.ts", {
      "@/config/site-target": { siteTarget: { isTest: target === "test" } },
      "@/content/products": products,
      "@/content/site-content": { siteContent: { metadata: { siteUrl: baseUrl } } },
    });
    const entries = sitemap.default();
    assert.deepEqual(Array.from(entries.filter((entry) => entry.lastModified && entry.url.startsWith(`${baseUrl}/armbaender/`) && entry.url !== `${baseUrl}/armbaender/`), (entry) => entry.url),
      [`${baseUrl}/armbaender/disabled/`, `${baseUrl}/armbaender/enabled/`]);
  });
}

test("Sitemap berücksichtigt bestätigte SEO-Veröffentlichungen und neue Katalogdaten nur für die passenden Seiten", async () => {
  const earlier = "2026-11-26T20:15:00+00:00";
  const expectedDates = {
    "0009": "2026-12-01T18:36:01Z",
    "0010": "2026-12-03T17:55:12Z",
    "0014": "2026-12-01T18:36:01Z",
    "0015": "2026-12-03T17:55:12Z",
    "0016": "2026-12-06T10:09:02Z",
    "0019": "2026-12-10T19:27:31Z",
    "0021": "2026-12-06T11:20:09Z",
    "0024": "2026-12-01T18:36:01Z",
    "0025": "2026-12-06T11:20:09Z",
    "0029": "2026-12-06T11:20:09Z",
  };
  const products = Object.keys(expectedDates).map((number) => ({
    sku: `CP-2026-${number}`, slug: `artikel-${number}`, updatedAt: earlier,
  }));
  products.push({ sku: "CP-2026-9999", slug: "unveraendert", updatedAt: earlier });

  for (const isTest of [false, true]) {
    const siteUrl = isTest ? "https://test.carmaja-perlen.de/" : "https://www.carmaja-perlen.de/";
    const sitemap = await evaluateModule("app/sitemap.ts", {
      "@/config/site-target": { siteTarget: { isTest } },
      "@/content/products": { visibleProducts: products },
      "@/content/site-content": { siteContent: { metadata: { siteUrl } } },
    });
    const dates = () => new Map(Array.from(sitemap.default(), (entry) => [entry.url, entry.lastModified]));
    const initial = dates();
    for (const product of products) {
      const expected = isTest ? earlier : expectedDates[product.sku.slice(-4)] ?? earlier;
      assert.equal(initial.get(`${siteUrl}armbaender/${product.slug}/`), expected, product.sku);
    }
    assert.equal(initial.has(siteUrl), true);
    assert.equal(initial.get(siteUrl), isTest ? undefined : "2026-12-06T09:35:42Z");
    for (const route of ["armbaender/", "armbandgroesse/", "material-pflege/"]) {
      assert.equal(initial.get(`${siteUrl}${route}`), isTest ? undefined : "2026-12-20");
    }
    assert.equal(initial.get(`${siteUrl}kontakt/`), undefined);
    assert.deepEqual(dates(), initial);

    // A later catalogue update takes precedence even with a different UTC offset.
    const later = "2026-12-21T12:00:00-06:00";
    products[0].updatedAt = later;
    assert.equal(dates().get(`${siteUrl}armbaender/${products[0].slug}/`), later);
    assert.equal(dates().get(`${siteUrl}armbaender/`), isTest ? undefined : later);
    products[0].updatedAt = earlier;
  }
});

test("Redigierte Produktdaten behalten die Originaltexte und deren Formatierung mit Rechtschreibkorrekturen", async () => {
  const catalog = JSON.parse(await source("content/products.json"));
  for (const original of catalog.products) {
    const product = { ...original, publicTitle: original.title };
    const before = structuredClone(product);
    const result = withProductEditorial(product);
    assert.deepEqual(product, before);
    if (!original.descriptionDocument) {
      assert.equal(result.descriptionDocument, original.descriptionDocument);
      continue;
    }
    assert.equal(result.descriptionDocument.version, original.descriptionDocument.version);
    const blocks = result.descriptionDocument.blocks;
    assert.equal(blocks.map(block => block.spans.map(span => span.text).join("")).join("\n\n"), result.description);
    assert.deepEqual(
      blocks.map(block => block.spans.map(({ text: _text, ...format }) => format)),
      original.descriptionDocument.blocks.map(block => block.spans.map(({ text: _text, ...format }) => format)),
    );
  }

  const editorial = JSON.parse(await source("content/product-editorial.json"));
  const product = {
    sku: "CP-2026-0014",
    sourceHash: editorial["CP-2026-0014"].sourceHash,
    publicTitle: "Amnethyst Armband",
    description: "Mit seinem tiefem Violett fasziniert der Amnethyst. Ihm werden innerer Frieden, Intution und Ausgeglichenheit zugeschrieben. Es handelt sich bei jedem Armband und ein handgefertigtes Unikat.",
    descriptionDocument: null,
    images: [],
  };
  const result = withProductEditorial(product);
  assert.equal(result.descriptionTitle, "Amethyst Armband");
  assert.match(result.description, /Mit seinem tiefem Violett fasziniert der Amethyst/);
  assert.match(result.description, /innerer Frieden, Intuition und Ausgeglichenheit/);
  assert.match(result.description, /bei jedem Armband um ein handgefertigtes Unikat/);
  assert.doesNotMatch(result.description, /Amnethyst|Intution/);

  const republished = { ...product, sourceHash: "a".repeat(64) };
  assert.equal(withProductEditorial(republished), republished);
});

test("die zehn geprüften Sets zeigen beide Umfänge, individuelle Alt-Texte und nur Rechtschreibkorrekturen", async () => {
  const catalog = JSON.parse(await source("content/products.json"));
  const sets = catalog.products.filter(({ sku }) => /^CP-2026-00(?:2[4-9]|3[0-3])$/.test(sku));
  assert.equal(sets.length, 10);

  const altTexts = new Set();
  for (const original of sets) {
    const product = { ...original, publicTitle: original.title };
    const result = withProductEditorial(product);
    const sizes = original.description.match(/für Erwachsene mit (ca\. [\d,]+ cm) Umfang und einem Armband für Kinder mit (ca\. [\d,]+ cm) Umfang/);
    assert.ok(sizes, original.sku);
    assert.equal(result.displaySize, `Erwachsene: ${sizes[1]} · Kinder: ${sizes[2]}`, original.sku);

    let expectedDescription = original.description.replace("Bitte beachten Sie das die", "Bitte beachten Sie, dass die");
    if (original.sku === "CP-2026-0031") expectedDescription = expectedDescription.replaceAll("Flourit", "Fluorit");
    if (original.sku === "CP-2026-0033") expectedDescription = expectedDescription.replace("Gute Laune", "gute Laune");
    assert.equal(result.description, expectedDescription, original.sku);
    assert.equal(result.publicTitle, original.title);
    assert.deepEqual(result.images.map(({ src }) => src), original.images.map(({ src }) => src));
    for (const [index, image] of result.images.entries()) {
      assert.notEqual(image.alt, original.images[index].alt);
      assert.doesNotMatch(image.alt, /Bild \d+ von \d+/);
      assert.equal(altTexts.has(image.alt), false);
      altTexts.add(image.alt);
    }

    const republished = { ...product, sourceHash: "a".repeat(64) };
    assert.equal(withProductEditorial(republished), republished);
  }
});

test("der Produktoutput nutzt nur oeffentliche, websitegenerierte Werte", async () => {
  const publicProducts = await source("lib/public-products-v2.mjs");
  const detail = await source("app/armbaender/[slug]/page.tsx");
  const overview = await source("components/product-list.tsx");
  const gallery = await source("components/product-image-gallery.tsx");

  assert.match(publicProducts, /formatMeasurement/);
  assert.match(publicProducts, /productVersion/);
  assert.match(publicProducts, /sourceHash/);
  assert.match(publicProducts, /priceMinor/);
  assert.match(publicProducts, /salesEnabled/);
  assert.match(publicProducts, /const ROOT_KEYS = \["products", "version"\]/);
  assert.match(publicProducts, /const PRODUCT_KEYS_V2 = \[/);
  assert.match(publicProducts, /const PRODUCT_KEYS_V3 = \[\.\.\.PRODUCT_KEYS_V2/);
  assert.match(publicProducts, /validateDescriptionDocument/);
  assert.match(publicProducts, /const publicTitle = requireString\(product\.title/);
  assert.match(publicProducts, /alt: `\$\{publicProductName\}, Bild/);
  assert.match(detail, /href="\/material-pflege\/"/);
  assert.doesNotMatch(detail, /siteContent\.care\.items/);
  assert.doesNotMatch(detail, /product\.careInstructions/);
  assert.doesNotMatch(detail, /product\.title/);
  assert.doesNotMatch(detail, /product\.stock/);
  assert.match(detail, /displaySize/);
  assert.match(detail, /displayPearlSize/);
  assert.match(overview, /displaySize/);
  assert.match(overview, /displayPearlSize/);
  assert.match(overview, /<Heading>[\s\S]*?<Link href=\{`\/armbaender\/\$\{product\.slug\}\/`\} prefetch=\{false\}>/);
  assert.doesNotMatch(overview, /Details ansehen/);
  assert.match(gallery, /role="dialog"/);
  assert.match(gallery, /const handleKeyDown/);
  assert.match(gallery, /document\.addEventListener\("keydown", handleKeyDown\)/);
  assert.match(gallery, /aria-label="Vorheriges Bild"/);
  assert.match(gallery, /aria-label="Nächstes Bild"/);
  assert.doesNotMatch(gallery, /product-lightbox-navigation/);
});

test("Produktion verwendet die neutrale Canonical-URL ohne Testziel", async () => {
  const target = await source("config/site-target.ts");
  const content = await source("content/site-content.ts");
  const layout = await source("app/layout.tsx");
  const detail = await source("app/armbaender/[slug]/page.tsx");
  const imprint = await source("app/impressum/page.tsx");
  const privacy = await source("app/datenschutz/page.tsx");

  assert.match(target, /target === "production"/);
  assert.match(target, /https:\/\/www\.carmaja-perlen\.de/);
  assert.match(target, /target === "test"/);
  assert.match(target, /https:\/\/test\.carmaja-perlen\.de/);
  assert.match(content, /siteUrl: siteTarget\.baseUrl/);
  assert.match(layout, /metadataBase: new URL\(siteContent\.metadata\.siteUrl\)/);
  assert.match(layout, /index: !siteTarget\.isTest/);
  assert.match(detail, /alternates:/);
  assert.match(detail, /canonical:/);
  assert.match(imprint, /canonical: "\/impressum\/"/);
  assert.match(privacy, /canonical: "\/datenschutz\/"/);
});
