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
  assert.equal(entry("", pin + "-fremd"), "pinterest-link");
  assert.equal(entry("", pin + "&utm_content=p05"), "pinterest-link");
  assert.equal(entry("https://www.pinterest.de/pin/1"), "pinterest");
  assert.equal(entry("https://www.carmaja-perlen.de/", pin), undefined);
  assert.equal(entry("https://checkout.stripe.com/", pin), undefined);
  assert.equal(entry("https://www.google.de/"), "google");
  assert.equal(entry("https://www.google.de.example.org/"), "other-website");
  assert.equal(entry("https://l.instagram.com/"), "instagram");
  assert.equal(entry(""), "direct-unknown");
});

test("Feste Kanalnamen und Markierungen bleiben getrennt, ohne freie Werte zu übertragen", () => {
  for (const [channel, host] of Object.entries({
    facebook: "l.facebook.com", instagram: "l.instagram.com", pinterest: "pin.it",
    tiktok: "vm.tiktok.com", whatsapp: "web.whatsapp.com",
  })) {
    assert.equal(entry("https://" + host + "/"), channel);
    assert.equal(entry("https://" + host + ".example.org/"), "other-website");
    const tag = "?utm_source=" + channel.toUpperCase() + "&utm_content=ignored";
    assert.equal(entry("", tag), channel + "-link");
    assert.equal(entry("https://www.google.de/", tag), channel + "-link");
    assert.equal(entry("https://carmaja-perlen.de/", tag), undefined);
    assert.equal(entry("", tag, false), channel === "instagram" ? channel : "other-social");
  }
  for (const medium of ["qr", "print", "email", "campaign"]) {
    assert.equal(entry("", "?utm_source=carmaja&utm_medium=" + medium), "marketing");
  }
  assert.equal(entry("", "?utm_source=carmaja&utm_medium=free-text"), "direct-unknown");
  assert.equal(entry("", "?utm_source=facebook&utm_source=tiktok"), "direct-unknown");
  assert.equal(entry("", "?utm_source=unknown"), "direct-unknown");
  assert.equal(entry("https://wa.me/x"), "whatsapp");
});

test("Januarlinks trennen Pins, Storys und Profil auch ohne Referrer", () => {
  const reader = readFileSync(new URL("../../scripts/statistics-source-reader.php", import.meta.url), "utf8");
  for (const [source, codes] of Object.entries({ pinterest: ["p01", "p02"], instagram: ["s01", "s02", "bio"] })) {
    const tag = `?utm_source=${source}&utm_medium=organic_social&utm_campaign=carmaja_2027_01&utm_content=`;
    for (const code of codes) {
      const key = `${source}-2701-${code}-link`;
      assert.equal(entry("", tag + code + "&extra=ignore"), key);
      assert.ok(reader.includes(`'${key}'`));
      assert.equal(entry("https://www.carmaja-perlen.de/", tag + code), undefined);
      assert.equal(entry("", tag + code, false), source === "pinterest" ? "other-social" : "instagram");
    }
    const url = tag + codes[0];
    for (const suffix of ["-unknown", "&utm_medium=organic_social", "&utm_campaign=other", "&utm_content=bio"]) {
      assert.equal(entry("", url + suffix), source + "-link");
    }
    assert.equal(entry("", url + "&utm_source=other"), "direct-unknown");
    assert.equal(entry("", url.replace("organic_social", "paid")), source + "-link");
    assert.equal(entry("", url.replace("2027_01", "2027_02")), source + "-link");
    assert.equal(entry("", tag + (source === "pinterest" ? "bio" : "p02")), source + "-link");
  }
});
