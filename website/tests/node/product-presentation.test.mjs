import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '../..');
const fixture = {
  productId: '11111111-1111-4111-8111-111111111111', productVersion: 7,
  sku: 'CP-2099-0001', slug: 'cp-2099-0001-testarmband', publicTitle: 'Künstliches Armband',
  description: 'Unveränderter Originaltext.\n\nZweiter Absatz.', descriptionDocument: null,
  materials: ['Teststein'], metalElements: [], displaySize: '18 cm', displayPearlSize: '8 mm',
  priceMinor: 2850, currency: 'eur', salesEnabled: true, notices: [],
  images: [{ src: '/images/products/CP-2099-0001/01.jpg', alt: 'Originalfoto', width: 3200, height: 3200 }],
};

// Actual React pages/components and policy code, with synthetic products only.
// No API calls, authentication, writes or production state.
function harness(products, target = 'production') {
  const cache = new Map();
  function load(name) {
    if (name === 'next/link') return { __esModule: true, default: props => React.createElement('a', props) };
    if (name === 'next/navigation') return { notFound() { throw new Error('not found'); } };
    if (name === '@/content/products') return {
      detailProducts: products, visibleProducts: products,
      findDetailProduct: slug => products.find(product => product.slug === slug),
      mainProductImage: product => product.images[0],
    };
    if (name === '@/components/site-header') return { SiteHeader: () => null };
    if (name === '@/components/site-footer') return { SiteFooter: () => null };
    if (name === '@/components/product-image-gallery') return { ProductImageGallery: ({ images, variant }) =>
      React.createElement('figure', { 'data-variant': variant }, images.map(image =>
        React.createElement('img', { key: image.src, src: image.src, alt: image.alt }))) };
    if (!name.startsWith('@/')) return require(name);
    const file = path.join(root, name.slice(2));
    if (/\.(?:mjs|json)$/.test(file)) return require(file);
    const filename = existsSync(file + '.ts') ? file + '.ts' : file + '.tsx';
    if (cache.has(filename)) return cache.get(filename);
    const exports = {};
    cache.set(filename, exports);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      transformers: { before: [() => source => ts.factory.updateSourceFile(source, [
        ...source.statements.filter(ts.isImportDeclaration),
        ...source.statements.filter(statement => !ts.isImportDeclaration(statement)),
      ])] },
    }).outputText;
    vm.runInNewContext(code, { exports, require: load, URL, process: { env: {
      CARMAJA_SITE_TARGET: target,
      CARMAJA_SITE_URL: target === 'test' ? 'https://test.carmaja-perlen.de' : 'https://www.carmaja-perlen.de',
    } } }, { filename });
    return exports;
  }
  return {
    load,
    list: () => renderToStaticMarkup(React.createElement(load('@/components/product-list').ProductList, { products })),
    detail: async product => renderToStaticMarkup(await load('@/app/armbaender/[slug]/page').default({ params: Promise.resolve({ slug: product.slug }) })),
  };
}
const visible = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const jsonLd = html => [...html.matchAll(/<script\b(?=[^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
  .map(([, data]) => JSON.parse(data));

test('Set-Detailtitel und Metadaten stimmen überein und lassen Originaltext und Katalogtitel bestehen', async () => {
  const product = {
    ...fixture,
    publicTitle: 'Teststein Set',
    detailTitle: 'Teststein-Armband-Set für Erwachsene und Kinder',
    metaDescription: 'Zwei handgefertigte Armbänder mit Teststein.',
  };
  const h = harness([product]);
  const metadata = await h.load('@/app/armbaender/[slug]/page').generateMetadata({ params: Promise.resolve({ slug: product.slug }) });
  assert.equal(metadata.title, product.detailTitle);
  assert.equal(metadata.description, product.metaDescription);
  assert.equal(metadata.openGraph.title, product.detailTitle);
  const html = await h.detail(product);
  assert.ok(html.includes(`<h1>${product.detailTitle}</h1>`));
  assert.equal(jsonLd(html).find(data => data['@type'] === 'Product').name, product.detailTitle);
  assert.ok(html.includes('<div class="product-lede"><p>Unveränderter Originaltext.</p><p>Zweiter Absatz.</p></div>'));
  assert.match(visible(h.list()), /Teststein Set/);
  assert.doesNotMatch(visible(h.list()), /Teststein-Armband-Set/);
});

test('Einzelarmbänder verlinken das jeweilige öffentliche Set einmal und behalten den Rosenquarz-Link', async () => {
  const pairs = [
    ['0010', '0025'], ['0012', '0027'], ['0015', '0029'], ['0018', '0028'], ['0019', '0024'],
  ];
  for (const [braceletSku, setSku] of pairs) {
    const bracelet = { ...fixture, sku: `CP-2026-${braceletSku}` };
    const set = { ...fixture, sku: `CP-2026-${setSku}`, slug: `cp-2026-${setSku}-fixture-set`,
      detailTitle: 'Teststein-Armband-Set für Erwachsene und Kinder' };
    const href = `href="/armbaender/${set.slug}/"`;
    const label = setSku === '0024'
      ? 'Passendes Rosenquarz-Zweier-Set ansehen'
      : 'Zum Teststein-Armband-Set für Erwachsene und Kinder';
    const html = await harness([bracelet, set]).detail(bracelet);
    const guides = html.match(/<ul class="product-guide-links">.*?<\/ul>/s)?.[0];
    assert.ok(guides?.includes(`${href}>${label}</a>`), braceletSku);
    assert.equal(html.split(href).length - 1, 1, braceletSku);
    assert.ok(!(await harness([bracelet]).detail(bracelet)).includes(href), braceletSku);
  }
});

test('Anfrageseiten enthalten WebPage, Breadcrumbs und Händlerdaten ohne Produkt- oder Angebotsauszeichnung', async () => {
  for (const salesEnabled of [true, false]) {
    const product = structuredClone({ ...fixture, custom: true, salesEnabled });
    const h = harness([product]);
    const html = await h.detail(product);
    const documents = jsonLd(html);
    const url = `https://www.carmaja-perlen.de/armbaender/${product.slug}/`;
    assert.equal(documents.filter(data => data['@type'] === 'Product').length, 0);
    assert.equal(documents.filter(data => data['@type'] === 'WebPage').length, 1);
    const page = documents.find(data => data['@type'] === 'WebPage');
    assert.equal(page['@id'], `${url}#webpage`);
    assert.equal(page.url, url);
    assert.equal(page.name, product.publicTitle);
    assert.equal(page.description, product.description);
    assert.deepEqual(page.image, product.images.map(image => `https://www.carmaja-perlen.de${image.src}`));
    for (const key of ['sku', 'brand', 'offers', 'review', 'aggregateRating']) assert.equal(key in page, false);
    const breadcrumbs = documents.find(data => data['@type'] === 'BreadcrumbList');
    assert.equal(breadcrumbs.itemListElement.length, 3);
    assert.equal(breadcrumbs.itemListElement[2].item, url);
    assert.equal(documents.filter(data => data['@type'] === 'Organization').length, 1);
    const metadata = await h.load('@/app/armbaender/[slug]/page').generateMetadata({ params: Promise.resolve({ slug: product.slug }) });
    assert.equal(metadata.alternates.canonical, `/armbaender/${product.slug}/`);
    assert.equal(metadata.robots.index, true);
    assert.equal(metadata.robots.follow, true);
  }
});

test('Anfrageartikel hat nur Anfrage und Absprachepreis, unabhängig von der unveränderten Verkaufsfreigabe', async () => {
  for (const salesEnabled of [true, false]) {
    const product = structuredClone({ ...fixture, custom: true, salesEnabled });
    const before = JSON.stringify(product);
    const h = harness([product]);
    const html = await h.detail(product);
    assert.match(html, /Preis nach Absprache/);
    assert.equal((html.match(/Wunscharmband anfragen/g) ?? []).length, 1);
    assert.match(html, /href="\/kontakt\/"/);
    assert.doesNotMatch(html, /Nicht verfügbar|Vorübergehend|In den Warenkorb|shop-buy-now|cmj-offer-seed|"offers"|type="number"/);
    assert.doesNotMatch(visible(html), /28,50/);
    assert.match(visible(html), /Unveränderter Originaltext\./);
    assert.match(visible(html), /Zweiter Absatz\./);
    assert.equal(JSON.stringify(product), before);
    assert.doesNotMatch(h.list(), /Nicht verfügbar|28,50/);
  }
});

test('Karten zeigen öffentliche EUR-Preise und behalten Reihenfolge, Bilder und Daten bei', () => {
  const products = [
    { ...structuredClone(fixture), sku: 'CP-2099-0003', slug: 'third', priceMinor: 3250 },
    { ...structuredClone(fixture), sku: 'CP-2099-0001', slug: 'first', priceMinor: 1, salesEnabled: false },
    { ...structuredClone(fixture), sku: 'CP-2099-0002', slug: 'second', custom: true, priceMinor: 4000 },
  ];
  const before = JSON.stringify(products);
  const html = harness(products).list();
  const cards = [...html.matchAll(/<article\b[\s\S]*?<\/article>/g)].map(match => match[0]);
  assert.equal(cards.length, 3);
  assert.match(visible(cards[0]), /32,50 €/);
  assert.match(visible(cards[1]), /0,01 €.*Nicht verfügbar/);
  assert.match(visible(cards[2]), /Preis nach Absprache/);
  assert.doesNotMatch(visible(cards[2]), /40,00/);
  for (const [index, product] of products.entries()) {
    assert.ok(cards[index].includes(`/armbaender/${product.slug}/`));
    assert.ok(cards[index].includes('data-variant="card"'));
    assert.ok(cards[index].includes(product.images[0].src));
  }
  assert.equal(JSON.stringify(products), before);
});

test('Normale Produkte behalten Live-Prüfung und fail-closed Kaufbereich statt statischem Preisfallback', async () => {
  const product = structuredClone(fixture);
  const html = await harness([product]).detail(product);
  assert.match(html, /Preis und Verfügbarkeit werden geprüft/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>In den Warenkorb/);
  assert.doesNotMatch(visible(html), /28,50|Preis nach Absprache|Wunscharmband anfragen/);
  assert.match(html, /cmj-offer-seed-/);
  const products = jsonLd(html).filter(data => data['@type'] === 'Product');
  assert.equal(products.length, 1);
  assert.equal(products[0].description, 'Handgefertigtes Künstliches Armband. Armbandumfang 18 cm. Perlengröße 8 mm.');
  assert.match(visible(html), /Unveränderter Originaltext\./);
  assert.equal(jsonLd(html).some(data => data['@type'] === 'WebPage'), false);
  const unavailable = { ...product, salesEnabled: false, displayPearlSize: 'Auf Anfrage' };
  const closed = await harness([unavailable]).detail(unavailable);
  assert.equal(jsonLd(closed).find(data => data['@type'] === 'Product').description,
    'Handgefertigtes Künstliches Armband. Armbandumfang 18 cm.');
  assert.match(closed, /Nicht verfügbar/);
  assert.doesNotMatch(closed, /shop-buy-now|In den Warenkorb/);
});

test('Versand steht direkt nach dem Kaufbutton und stimmt mit Vertrag und freigegebenem Legal Bundle überein', async () => {
  const h = harness([fixture]);
  const html = await h.detail(fixture);
  assert.match(html, /In den Warenkorb<\/button><p class="product-shipping-summary">/);
  assert.match(visible(html), /einmalig 2,70 € je Bestellung/);
  assert.match(visible(html), /voraussichtlich 2–4 Werktage nach endgültiger Zahlungsbestätigung/);
  assert.match(html, /href="\/versand-und-zahlung\/"/);
  const bundle = h.load('@/content/legal-bundles').getActiveLegalBundle();
  const shipping = JSON.stringify(bundle.texts.shipping);
  assert.equal(bundle.status, 'approved');
  assert.match(shipping, /einmalig 2,70 € je Bestellung/);
  assert.match(shipping, /2 bis 4 Werktage nach endgültiger Zahlungsbestätigung/);
  const config = require('../../config/production-shop-deployment.json');
  assert.equal(config.shop.shippingAmountMinor, 270);
  assert.equal(config.shop.shippingMinBusinessDays, 2);
  assert.equal(config.shop.shippingMaxBusinessDays, 4);
});

test('Testdarstellung bleibt ohne Produktions-URLs oder private Deploymentkonfiguration', async () => {
  for (const custom of [false, true]) {
    const product = { ...fixture, custom };
    const html = await harness([product], 'test').detail(product);
    if (!custom) assert.match(html, /product-shipping-summary/);
    assert.equal(jsonLd(html).length, 0);
    assert.doesNotMatch(html, /www\.carmaja-perlen\.de|\/home\/www\/|runtime-config|production-shop-deployment/);
  }
});
