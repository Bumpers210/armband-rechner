import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isInquiryProduct, withProductEditorial } from '../../lib/product-editorial.mjs';
import { buildMerchantFeed, merchantCatalogProjection } from '../../lib/merchant-feed.mjs';
import { withLiveOffer } from '../../lib/live-product-offer.mjs';
import { verifyInquiry } from '../../scripts/verify-inquiry.mjs';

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
  const links = [];
  function load(name) {
    if (name === 'next/link') return { __esModule: true, default: ({ prefetch, ...props }) => {
      links.push({ href: props.href, prefetch });
      return React.createElement('a', props);
    } };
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
    links,
    list: (showDetailLinks = false) => renderToStaticMarkup(React.createElement(
      load('@/components/product-list').ProductList, { products, showDetailLinks })),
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

test('Redaktioneller Linktext gilt nur im Katalog und fällt sonst auf den Produktnamen zurück', async () => {
  const product = { ...fixture, catalogLinkText: 'Testarmband mit matten Perlen' };
  const other = { ...fixture, sku: 'CP-2099-0002', slug: 'test-set', publicTitle: 'Teststein Set' };
  const h = harness([product, other]);
  const catalog = h.list(true);
  assert.ok(catalog.includes(`href="/armbaender/${product.slug}/">${product.catalogLinkText}</a>`));
  assert.ok(catalog.includes(`href="/armbaender/${other.slug}/">${other.publicTitle}</a>`));
  assert.ok(h.list().includes(`href="/armbaender/${product.slug}/">${product.publicTitle}</a>`));
  assert.ok((await h.detail(product)).includes(`<h1>${product.publicTitle}</h1>`));
});

test('Armband und Set verlinken den zugeordneten sichtbaren Artikel einmal bei der Größenhilfe', async () => {
  const pairs = [
    ['0010', '0025'], ['0012', '0027'], ['0015', '0029'], ['0018', '0028'],
    ['0019', '0024', 'Passendes Rosenquarz-Zweier-Set ansehen'],
    ['0021', '0033', 'Zum Sonnenstein-Armband-Set für Erwachsene und Kinder'],
    ['0025', '0010', 'Zum einzelnen Amazonit-Armband'],
    ['0027', '0012', 'Zum einzelnen Karneol-Armband'],
    ['0028', '0018', 'Zum einzelnen Bergkristall-Armband'],
    ['0029', '0015', 'Zum einzelnen Armband mit afrikanischem Türkis'],
  ];
  for (const [from, to, label = 'Zum Testartikel'] of pairs) {
    const product = { ...fixture, sku: `CP-2026-${from}` };
    const target = { ...fixture, sku: `CP-2026-${to}`, slug: `cp-2026-${to}-testartikel`, detailTitle: 'Testartikel' };
    const href = `href="/armbaender/${target.slug}/"`;
    const h = harness([product, target]);
    const html = await h.detail(product);
    assert.match(html, /class="quick-spec".*?href="\/armbandgroesse\/">Größenhilfe<\/a><\/dd>/s);
    assert.equal(h.links.find(link => link.href === `/armbaender/${target.slug}/`)?.prefetch, false, from);
    const guides = html.match(/<ul class="product-guide-links">.*?<\/ul>/s)?.[0];
    assert.ok(guides?.includes(`${href}>${label}</a>`), from);
    assert.equal(html.split(href).length - 1, 1, from);
    assert.ok(!(await harness([product]).detail(product)).includes(href), from);
  }
});

test('Neuveröffentlichung mit neuer Version, Text, Bild und Preis bleibt eine Anfrage', async () => {
  const sku = 'CP-2026-0023';
  const productId = 'a6ff01f8-29a3-45c2-bea2-55a5f08fa2eb';
  assert.ok(isInquiryProduct({ sku }));
  assert.ok(isInquiryProduct({ productId: productId.toUpperCase() }));
  for (const salesEnabled of [true, false]) {
    const raw = { ...fixture, sku, productId, sourceHash: 'a'.repeat(64), productVersion: 99,
      publicTitle: 'Neue Gestaltung', slug: 'individuell', description: 'Geänderter Text.',
      images: [{ ...fixture.images[0], src: '/images/products/CP-2026-0023/02.jpg', alt: 'Anderes Bild' }],
      salesEnabled, priceMinor: 8756 };
    const before = structuredClone(raw);
    const product = withProductEditorial(raw);
    assert.deepEqual(raw, before);
    assert.deepEqual(merchantCatalogProjection([raw, fixture]).products.map(p => p.sku), [fixture.sku]);
    for (const target of ['production', 'test']) {
      const h = harness([product], target);
      const detail = await h.detail(product);
      const card = h.list();
      for (const markup of [card, detail]) {
        assert.match(markup, /Größe und Perlen nach Wunsch/);
        assert.doesNotMatch(visible(markup), /Nach Absprache.*Nach Absprache/);
      }
      assert.match(detail, /Geänderter Text/);
      assert.match(detail, /Anderes Bild/);
      verifyInquiry(product, card, detail);
      for (const leak of ['40&nbsp;€', '87,56 EUR', 'In den Warenkorb', '<meta name="description" content="40 €">',
        '<script type="application/ld+json">{"@type":"WebPage","description":"40 €"}</script>',
        '{"@graph":[{"@type":"Offer"}]}', '{"@type":"Product"}', '{"priceMinor":8756}']) {
        assert.throws(() => verifyInquiry(product, card, detail + leak));
        assert.throws(() => verifyInquiry(product, card + leak, detail));
      }
    }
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

test('Produktkarten und Empfehlungen laden keine Detailseiten vor und behalten ihre Links', async () => {
  const products = [fixture, { ...fixture, sku: 'CP-2099-0002', slug: 'second', salesEnabled: false }];
  for (const target of ['test', 'production']) {
    const h = harness(products, target);
    const html = h.list();
    for (const { slug } of products) {
      const href = `/armbaender/${slug}/`;
      assert.ok(html.includes(`href="${href}"`));
      assert.deepEqual(h.links.filter(link => link.href === href), [{ href, prefetch: false }]);
    }
    const detail = harness(products, target);
    assert.match(await detail.detail(fixture), /Ähnliche Armbänder/);
    assert.deepEqual(detail.links.filter(link => link.href === '/armbaender/second/'),
      [{ href: '/armbaender/second/', prefetch: false }]);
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
  const h = harness([withProductEditorial(product)]);
  const html = await h.detail(product);
  assert.match(html, /Preis und Verfügbarkeit werden geprüft/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>In den Warenkorb/);
  assert.doesNotMatch(visible(html), /28,50|Preis nach Absprache|Wunscharmband anfragen/);
  assert.match(html, /cmj-offer-seed-/);
  const products = jsonLd(html).filter(data => data['@type'] === 'Product');
  assert.equal(products.length, 1);
  const live = { productId: product.productId, priceMinor: product.priceMinor, currency: 'eur', available: true, availableQuantity: 2 };
  const { offers } = withLiveOffer(products[0], {}, live);
  assert.match(visible(h.list()), /28,50 €/);
  assert.equal(offers.price, '28.50');
  assert.equal(offers.priceCurrency, 'EUR');
  const xml = await buildMerchantFeed([product], async () => live);
  assert.ok(xml.includes('<g:price>' + offers.price + ' ' + offers.priceCurrency + '</g:price>'));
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

test('Detailseite: Kaufbereich und Maße vor dem Originaltext, danach passende Bilder und Preise', async () => {
  const second = { ...fixture, sku: 'CP-2099-0002', slug: 'second', priceMinor: 3590, publicTitle: 'Zweites Armband' };
  const h = harness([fixture, second], 'test');
  const html = await h.detail(fixture);
  assert.match(visible(html), /Verfügbarkeit werden geprüft.*Armbandumfang.*Perlengröße.*In den Warenkorb.*Unveränderter Originaltext.*Ähnliche Armbänder.*Zweites Armband.*35,90 €/);
  assert.match(html, /class="related-grid".*?<img /s);
  assert.match(html, /aria-label="Ein Stück mehr" disabled/);
});
