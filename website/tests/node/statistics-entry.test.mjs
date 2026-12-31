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
