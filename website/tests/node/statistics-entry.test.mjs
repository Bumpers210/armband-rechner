import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const tracker = readFileSync(new URL("../../components/pageview-tracker.tsx", import.meta.url), "utf8");

function entry(referrer, search = "", enabled = true) {
  const source = tracker.slice(tracker.indexOf("function hostMatches"), tracker.indexOf("function sendPageView"));
  const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022 });
  return runInNewContext(js + "\nclassifyEntrySource(referrer)", {
    referrer, URL, URLSearchParams, window: { location: { hostname: "www.carmaja-perlen.de", search } },
    process: { env: { NEXT_PUBLIC_PIN_SOURCES_ENABLED: String(enabled) } },
  });
}

test("Einstiege behalten ausschließlich bekannte Herkunftskategorien", () => {
  const pin = "?utm_source=pinterest&utm_medium=organic_social&utm_campaign=carmaja_weihnachten_2026&utm_content=p04";
  assert.equal(entry("", pin), "pinterest-p04");
  assert.equal(entry("", pin, false), "other-social");
  assert.equal(entry("", pin + "-fremd"), "pinterest");
  assert.equal(entry("https://www.pinterest.de/pin/1"), "pinterest");
  assert.equal(entry("https://www.carmaja-perlen.de/", pin), undefined);
  assert.equal(entry("https://checkout.stripe.com/", pin), undefined);
  assert.equal(entry("https://www.google.de/"), "google");
  assert.equal(entry("https://www.google.de.example.org/"), "other-website");
  assert.equal(entry("https://l.instagram.com/"), "instagram");
  assert.equal(entry(""), "direct-unknown");
});
