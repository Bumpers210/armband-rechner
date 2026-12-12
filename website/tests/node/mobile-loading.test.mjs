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

test("mobile hero requests the matching small source; backdrop is discovered before CSS", async () => {
  const page = await source("app/page.tsx");
  assert.match(page, /imageSizes=\{heroSizes\}/);
  assert.match(page, /sizes=\{heroSizes\}/);
  assert.match(page, /href=\{adventStillleben.src\} fetchPriority="high"/);
  assert.match(page, /calc\(68\.06vw - \.8rem\)/);
  // Moto G Power / Lighthouse: 412 CSS px at DPR 1.75. Its actual frame
  // needs 469px, not the 491px hint that selected the 960px/95KB image.
  const required = (412 * .6806 - .8 * 16) * 1.75;
  assert.ok(required <= 480 && required > 460);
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
