import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { buildMerchantFeed, fetchMerchantOffer, loadMerchantCatalog, merchantCatalogProjection } from "../../lib/merchant-feed.mjs";
import { createMerchantFeedServer, merchantFeedPath } from "../../scripts/serve-merchant-feed.mjs";

function article(sku, overrides = {}) {
  return {
    sku,
    slug: sku.toLowerCase() + "-armband",
    productId: sku + "-id",
    salesEnabled: true,
    publicTitle: "Stein & \"Glanz\" <Armband>",
    // Deliberately different from the live offer.
    priceMinor: 99,
    displaySize: "18,5 cm",
    metalElements: ["Edelstahl"],
    images: [{ src: "/alternative.jpg" }, { src: "/hauptbild.jpg", isMain: true }],
    ...overrides,
  };
}

function offer(productId, overrides = {}) {
  return { productId, currency: "eur", priceMinor: 2450, available: true, availableQuantity: 2, ...overrides };
}

test("uses API offers and main images, escapes XML and excludes inquiries and unavailable-for-sale products", async () => {
  const products = [
    article("CP-2026-0010"),
    article("CP-2026-0024", { displaySize: "Erwachsene: ca. 18,5 cm · Kinder: ca. 14,5 cm" }),
    article("CP-2026-0023"),
    article("CP-2026-0015", { custom: true }),
    article("CP-2026-0042", { salesEnabled: false }),
  ];
  const calls = [];
  const xml = await buildMerchantFeed(products, async (id) => {
    calls.push(id);
    return id === products[0].productId
      ? offer(id)
      : offer(id, { available: false, availableQuantity: 0, priceMinor: 3205 });
  });

  assert.deepEqual(calls, products.slice(0, 2).map((product) => product.productId));
  assert.equal((xml.match(/<item>/g) ?? []).length, 2);
  assert.match(xml, /xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0"/);
  assert.match(xml, /<g:title>Stein &amp; &quot;Glanz&quot; &lt;Armband&gt;<\/g:title>/);
  assert.match(xml, /<g:image_link>https:\/\/www\.carmaja-perlen\.de\/hauptbild\.jpg<\/g:image_link>/);
  assert.match(xml, /<g:link>https:\/\/www\.carmaja-perlen\.de\/armbaender\/cp-2026-0010-armband\/<\/g:link>/);
  assert.match(xml, /Erwachsene: ca\. 18,5 cm · Kinder: ca\. 14,5 cm/);
  assert.match(xml, /<g:condition>new<\/g:condition>/);
  assert.match(xml, /<g:availability>in_stock<\/g:availability>\s*<g:price>24\.50 EUR<\/g:price>/);
  assert.match(xml, /<g:availability>out_of_stock<\/g:availability>\s*<g:price>32\.05 EUR<\/g:price>/);
  assert.doesNotMatch(xml, /0023|0042|0\.99 EUR|return_policy|availableQuantity|alternative\.jpg/);
});

test("uses the published catalog with the editorial title and both set sizes", async () => {
  const products = loadMerchantCatalog();
  const bracelet = products.find((product) => product.sku === "CP-2026-0008");
  const set = products.find((product) => product.sku === "CP-2026-0024");
  const xml = await buildMerchantFeed([bracelet, set], async (id) => offer(id));
  assert.match(xml, /<g:title>Fluorit-Armband<\/g:title>/);
  assert.match(xml, /<g:id>CP-2026-0024<\/g:id>\s*<g:title>Rosenquarz Set<\/g:title>/);
  assert.match(xml, /Erwachsene: ca\. 18,5 cm · Kinder: ca\. 14,5 cm/);
});

test("exports only public feed metadata, with no staged price or stock", () => {
  const product = article("CP-2026-0010", { availableQuantity: 99, draftId: "private" });
  const catalog = merchantCatalogProjection([product, article("CP-2026-0023")]);
  assert.deepEqual(catalog, {
    version: 1,
    products: [{
      sku: product.sku,
      productId: product.productId,
      slug: product.slug,
      title: product.publicTitle,
      description: `${product.publicTitle} von Carmaja-Perlen. Armbandumfang: 18,5 cm. Metallelemente: Edelstahl.`,
      image: "/hauptbild.jpg",
    }],
  });
  assert.deepEqual(merchantCatalogProjection([]), { version: 1, products: [] });
});

test("only the two pilot sets use their reviewed landing-page heading as a structured title", async () => {
  const products = loadMerchantCatalog();
  const pilot = new Map([
    ["CP-2026-0025", "Amazonit-Armband-Set für Erwachsene und Kinder"],
    ["CP-2026-0028", "Bergkristall-Armband-Set für Erwachsene und Kinder"],
  ]);
  const { products: catalog } = merchantCatalogProjection(products);
  const xml = await buildMerchantFeed(products, async (id) => offer(id));
  assert.deepEqual(new Set(catalog.filter((row) => row.structuredTitle).map((row) => row.sku)), new Set(pilot.keys()));
  for (const item of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const sku = item[1].match(/<g:id>([^<]+)<\/g:id>/)[1];
    if (pilot.has(sku)) {
      assert.equal(products.find((product) => product.sku === sku).detailTitle, pilot.get(sku));
      assert.ok(item[1].includes(`<g:content>${pilot.get(sku)}</g:content>`));
      assert.match(item[1], /<g:structured_title><g:digital_source_type>trained_algorithmic_media<\/g:digital_source_type>/);
      assert.doesNotMatch(item[1], /<g:title>/);
    } else {
      assert.match(item[1], /<g:title>/);
      assert.doesNotMatch(item[1], /<g:structured_title>/);
    }
  }
  const newPublication = article("CP-2026-0025");
  const fallback = await buildMerchantFeed([newPublication], async (id) => offer(id));
  assert.match(fallback, /<g:title>Stein &amp;/);
  assert.doesNotMatch(fallback, /<g:structured_title>/);
});

test("rejects an empty catalog, duplicate IDs and an invalid offer", async () => {
  const product = article("CP-2026-0010");
  await assert.rejects(buildMerchantFeed([], () => assert.fail()), /nichtleeren Katalog/);
  await assert.rejects(buildMerchantFeed([product, product], () => assert.fail()), /eindeutige Artikelnummern/);
  const duplicateId = article("CP-2026-0024", { productId: product.productId });
  await assert.rejects(buildMerchantFeed([product, duplicateId], () => assert.fail()), /eindeutige Produkt-IDs/);
  for (const broken of [
    offer("different"),
    offer(product.productId, { currency: "usd" }),
    offer(product.productId, { priceMinor: 0 }),
    offer(product.productId, { availableQuantity: 0 }),
  ]) {
    await assert.rejects(buildMerchantFeed([product], async () => broken), /Ungültiges Shop-Angebot/);
  }
});

test("requests the existing public product endpoint with a deadline and rejects HTTP errors", async () => {
  const id = "7996e708-6982-4b54-8142-6a876af9bc04";
  const actual = await fetchMerchantOffer(id, async (url, options) => {
    assert.equal(url, `https://api.carmaja-perlen.de/shop/v3/products/${id}`);
    assert.equal(options.headers.Origin, "https://www.carmaja-perlen.de");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ product: offer(id) });
  });
  assert.deepEqual(actual, offer(id));
  await assert.rejects(fetchMerchantOffer(id, async () => new Response(null, { status: 503 })), /HTTP 503/);
});

test("the default feed reads all 24 offers once and matches responses by product ID", async (t) => {
  const products = loadMerchantCatalog();
  const ids = merchantCatalogProjection(products).products.map((row) => row.productId);
  let invalid = false;
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin + endpoint.pathname, "https://api.carmaja-perlen.de/shop/v3/product-offers");
    assert.deepEqual(endpoint.searchParams.get("ids").split(","), ids);
    const offers = ids.map((id, i) => offer(id, { priceMinor: 2450 + i })).reverse();
    if (invalid) offers[0] = offers[1];
    return Response.json({ products: offers });
  });
  const xml = await buildMerchantFeed(products);
  assert.equal(request.mock.callCount(), 1);
  const prices = Array.from(xml.matchAll(/<g:price>([^<]*)<\/g:price>/g), (match) => match[1]);
  assert.deepEqual(prices, ids.map((_, i) => ((2450 + i) / 100).toFixed(2) + " EUR"));
  invalid = true;
  await assert.rejects(buildMerchantFeed(products), /Ungültiges Shop-Angebot/);
});

test("serves fresh XML locally and sends no partial or stale XML when the API fails", async (t) => {
  const first = article("CP-2026-0010");
  const second = article("CP-2026-0024");
  let priceMinor = 2900;
  let fail = false;
  t.mock.method(console, "error", () => {});
  const server = createMerchantFeedServer({
    loadCatalog: () => [first, second],
    loadOffer: async (id) => {
      if (fail && id === second.productId) throw new Error("API unavailable");
      return offer(id, { priceMinor });
    },
  });
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const endpoint = base + merchantFeedPath;

  const initial = await fetch(endpoint);
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get("content-type"), "application/rss+xml; charset=utf-8");
  assert.equal(initial.headers.get("cache-control"), "no-store");
  assert.match(await initial.text(), /29\.00 EUR/);
  priceMinor = 3100;
  assert.match(await (await fetch(endpoint)).text(), /31\.00 EUR/);
  fail = true;
  const failure = await fetch(endpoint);
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get("retry-after"), "60");
  assert.doesNotMatch(await failure.text(), /<item>|31\.00 EUR/);
  const wrongMethod = await fetch(endpoint, { method: "POST" });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET");
  assert.equal((await fetch(base + "/")).status, 404);
});
