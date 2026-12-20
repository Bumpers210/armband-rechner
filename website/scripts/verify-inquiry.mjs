import assert from "node:assert/strict";

// Inspect the exported markup independently of the React component and its flags.
export function verifyInquiry(product, card, detail) {
  const message = "Anfrageartikel " + product.sku;
  assert(product.custom && !product.salesEnabled && !("priceMinor" in product) && !("currency" in product),
    message + " hat noch Verkaufsdaten");
  assert(card?.includes("Preis nach Absprache") && detail.includes("Preis nach Absprache")
    && /<a\b[^>]*href="\/kontakt\/"[^>]*>Wunscharmband anfragen<\/a>/.test(detail),
    message + " ohne Anfragehinweis oder Kontaktlink");
  // The Organization schema includes site-wide shipping fees, not product prices.
  const amounts = /\d\s*(?:€|eur(?:o)?\b)|(?:€|\beur(?:o)?\b)\s*\d/iu;
  assert.doesNotMatch(JSON.stringify(product), amounts, message + " mit Preis im Produkttext");
  for (const html of [card, detail]) {
    const text = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xA0);/gi, " ")
      .replace(/&(?:euro|#8364|#x20ac);/gi, "€");
    assert.doesNotMatch(text, amounts, message + " mit Festpreis");
    for (const [meta] of html.matchAll(/<meta\b[^>]*>/gi)) {
      assert.doesNotMatch(meta, amounts, message + " mit Festpreis in Metadaten");
    }
    for (const [, json] of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      if (JSON.parse(json)["@type"] !== "Organization") {
        assert.doesNotMatch(json, amounts, message + " mit Festpreis in strukturierten Daten");
      }
    }
    assert.doesNotMatch(html, /shop-buy-now|cmj-offer-|In den Warenkorb|Jetzt kaufen|itemprop=["']price|product:price/i,
      message + " mit Kaufangebot");
    assert.doesNotMatch(html.replaceAll('\\"', '"'),
      /"(?:priceMinor|price|priceCurrency|offers)"\s*:|"@type"\s*:\s*(?:\[[^\]]*)?"(?:Product|Offer|AggregateOffer)"/i,
      message + " mit Preis- oder Angebotsdaten");
  }
}
