import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readShopJson, SHOP_READ_TIMEOUT_MS } from "../../lib/shop-read.mjs";

const source = name => readFile(new URL(`../../${name}`, import.meta.url), "utf8");

test("preconnect reuses the configured credentialed shop origin without a second request", async () => {
  const layout = await source("app/layout.tsx");
  assert.match(layout, /<link rel="preconnect" href=\{shopApiOrigin\} crossOrigin="use-credentials"/);
  assert.doesNotMatch(layout, /https:\/\/(?:test-)?api\./);
});

test("shop GETs keep credentials and no-store without retries", async () => {
  let calls = 0;
  const { response, data } = await readShopJson("https://test.invalid/shop/v3/context", {
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, "https://test.invalid/shop/v3/context");
      assert.equal(options.method, "GET");
      assert.equal(options.credentials, "include");
      assert.equal(options.cache, "no-store");
      assert.equal(options.signal.aborted, false);
      return new Response(JSON.stringify({context: {csrfToken: "synthetic"}}));
    },
  });
  assert.equal(response.status, 200);
  assert.equal(data.context.csrfToken, "synthetic");
  assert.equal(calls, 1);
  assert.equal(SHOP_READ_TIMEOUT_MS, 8000);
});

for (const stage of ["connection", "body"]) {
  test(`hung ${stage} is bounded and aborted once`, async () => {
    let captured, calls = 0;
    await assert.rejects(readShopJson("https://test.invalid/", {
      timeoutMs: 20,
      fetchImpl: async (_url, {signal}) => {
        captured = signal; calls++;
        return stage === "connection" ? new Promise(() => {}) : {json: () => new Promise(() => {})};
      },
    }), {name: "TimeoutError"});
    assert.equal(captured.aborted, true);
    assert.equal(calls, 1);
  });
}

test("unmount aborts immediately, including before a request starts", async () => {
  for (const before of [true, false]) {
    const controller = new AbortController();
    let called = false;
    if (before) controller.abort();
    const pending = readShopJson("https://test.invalid/", {
      signal: controller.signal,
      fetchImpl: async () => { called = true; return new Promise(() => {}); },
    });
    if (!before) controller.abort();
    await assert.rejects(pending, {name: "AbortError"});
    assert.equal(called, !before);
  }
});

test("invalid responses fail closed; an explicit second read can recover", async () => {
  await assert.rejects(readShopJson("https://test.invalid/", {fetchImpl: async () => new Response("broken")}));
  const failed = await readShopJson("https://test.invalid/", {fetchImpl: async () => new Response("{}", {status: 503})});
  assert.equal(failed.response.ok, false);
  const recovered = await readShopJson("https://test.invalid/", {fetchImpl: async () => new Response('{"ok":true}')});
  assert.equal(recovered.data.ok, true);
});

test("consent neither shifts document content nor blocks the whole viewport", async () => {
  const css = await source("app/statistics-consent.css");
  assert.match(css, /\.statistics-consent-shell \{[^}]*position: fixed;[^}]*pointer-events: none/s);
  assert.match(css, /\.statistics-consent-shell > \.statistics-consent \{[^}]*pointer-events: auto;[^}]*max-height:[^}]*overflow-y: auto/s);
  assert.match(css, /\.statistics-consent-result \{[^}]*position: absolute/s);
  const ui = await source("components/statistics-consent.tsx");
  assert.match(ui, /setOpen\(dailyVisitorChoice\(document.cookie\) === null\)/);
  for (const choice of ["allow", "deny"]) assert.ok(ui.includes(`choose("${choice}")`));
});

test("Modern Boho prioritizes one compact main photo without a seasonal background download", async () => {
  const page = await source("app/boho/home.tsx");
  const layout = await source("app/layout.tsx");
  assert.equal(page.match(/fetchPriority="high"/g)?.length, 1);
  assert.match(page, /className="boho-arch" src=\{portrait\}[^>]*loading="eager"/);
  assert.doesNotMatch(page + layout, /advent-stillleben|adventszeit\.css|adventsgruss/);
  const css = await source("app/boho/theme.css");
  assert.match(css, /\.boho-arch[^{}]*\{[^}]*width: 42%/);
  assert.doesNotMatch(css, /@import|url\(["']?https?:/);
});

test("Modern Boho keeps both mobile hero images below 100 KiB together", async () => {
  const { default: sharp } = await import("sharp");
  const bytes = await Promise.all(["sonnenstein", "handgelenk"].map(name =>
    readFile(new URL("../../app/boho/" + name + ".webp", import.meta.url))));
  const [main, wrist] = await Promise.all(bytes.map(buffer => sharp(buffer).metadata()));
  assert.deepEqual([main.format, wrist.format], ["webp", "webp"]);
  assert.ok(main.width >= 412 * .42 * 2 && wrist.width >= 412 * .29 * 2);
  assert.ok(bytes[0].length + bytes[1].length < 100 * 1024);
});

test("secondary mobile cards upgrade before scrolling into view, without delaying detail or priority images", async () => {
  const gallery = await source("components/product-image-gallery.tsx");
  assert.ok(gallery.includes('variant === "card" && !prioritize && image.webpPreviews?.[240]'));
  assert.ok(gallery.includes('media="(width < 48rem) and (scripting: enabled)"'));
  assert.match(gallery, /<img\s+ref=\{previewRef\}/);
  assert.ok(gallery.includes("observer.observe(previewRef.current)"));
  assert.ok(gallery.includes("observer.disconnect()"));
  assert.match(gallery, /thumbnail && !nearViewport[\s\S]*srcSet=\{thumbnail\}[\s\S]*srcSet=\{webpSrcSet\}/);
});

test("only GETs have a deadline; mutation semantics and retry button stay unchanged", async () => {
  const cart = await source("lib/cart-client.ts");
  const product = await source("components/shop-buy-now.tsx");
  assert.match(cart, /readShopJson<.*context/);
  assert.match(cart, /readShopJson<.*cart/);
  assert.match(cart, /await fetch\(`\$\{shopApiOrigin\}\/shop\/v3\/cart`, \{\s*method: "PUT"/);
  assert.match(product, /readShopJson<\{product\?: unknown\}>/);
  assert.match(product, /setLoadAttempt\(\(attempt\) => attempt \+ 1\)/);
  assert.match(product, /disabled=\{busy \|\| loadFailed \|\| !product\?\.available/);
});
