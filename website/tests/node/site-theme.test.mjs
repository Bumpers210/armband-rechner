import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = (name) => readFile(new URL(`../../${name}`, import.meta.url), "utf8");

test("Modern Boho: Carmaja bleibt auch bei wenig Platz in Kopf- und Fußzeile ungeteilt", async () => {
  const css = await source("app/boho/theme.css");
  for (const component of ["site-header", "site-footer"]) {
    assert.match(await source(`components/${component}.tsx`), /className="v2-brand-primary"/);
  }
  assert.match(css, /\.v2-page \.v2-brand-primary\s*\{[^}]*white-space:\s*nowrap/);
  assert.doesNotMatch(css, /\.v2-brand-primary[^{}]*\{[^}]*(?:overflow-wrap:\s*anywhere|text-wrap:\s*balance)/);
});

test("Startseitenfoto bleibt ohne Mond- und Kreisornamente; andere Bereiche bleiben dekoriert", async () => {
  const page = await source("app/boho/home.tsx");
  const hero = page.match(/<section className="boho-hero"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(hero, "Startseitenbild fehlt");
  assert.match(hero, /className="boho-collage" href=\{sunstoneHref\}/);
  assert.match(hero, /src=\{portrait\}[^>]*fetchPriority="high"[^>]*loading="eager"/);
  assert.match(hero, /src=\{wrist\}/);
  assert.match(hero, /<figcaption>Sonnenstein/);
  assert.doesNotMatch(hero, /CelestialOrnament|v2-hero-orbit/);
  assert.match(hero, /boho-sun/);
  assert.match(await source("app/page.tsx"), /<BohoHome\s*\/>/);
  assert.match(await source("app/layout.tsx"), /data-design="modern-boho"/);
  assert.doesNotMatch(await source("app/site.css"), /\.v2-hero-orbit/);
});

test("Öffentliche Rückkehr- und Fehlerseiten behalten den gemeinsamen Seitenrahmen", async () => {
  for (const name of ["shop/success/page.tsx", "shop/cancel/page.tsx", "shop/error/page.tsx", "warenkorb/page.tsx", "not-found.tsx"]) {
    const page = await source(`app/${name}`);
    for (const contract of [/className="v2-page"/, /<SiteHeader\s*\/>/, /<SiteFooter\s*\/>/, /<CelestialOrnament\s*\/>/, /id="main-content"/]) {
      assert.match(page, contract, name);
    }
  }
});

test("Design bleibt dekorativ; Produkthinweise bleiben kompakt und der neue Einstieg ohne Ritualspruch", async () => {
  const ornament = await source("components/celestial-ornament.tsx");
  assert.match(ornament, /aria-hidden="true"/);
  assert.match(ornament, /focusable="false"/);
  const copy = await source("content/site-content.ts");
  assert.match(copy, /braceletLabel = "Handgefertigte Armbänder aus Natursteinen"/);
  assert.match(copy, /tagline: braceletLabel/);
  assert.doesNotMatch(copy, /Ein kleines Ritual|Handarbeit · Herzensstücke/);
  const css = await source("app/site.css");
  assert.match(css, /--background: var\(--v2-canvas\)/);
  assert.match(css, /\.product-notices h2\s*\{[^}]*font-size: 0\.75rem/s);
  const cart = await source("components/shop-cart.tsx");
  assert.match(cart, /className="shop-cart" aria-live="polite"/);
  assert.match(cart, /disabled=\{busy \|\| !cart\.canCheckout \|\| quantityLimitExceeded\}/);
});

test("Footer zentriert Ornament und Marke, vereinheitlicht Statistiklinks und benennt Instagram sichtbar", async () => {
  const footer = await source("components/site-footer.tsx");
  const instagram = await source("components/instagram-link.tsx");
  const styles = await source("app/site.css");
  assert.match(footer, /v2-footer-branding[\s\S]*<CelestialOrnament\s*\/>[\s\S]*className="v2-brand"/);
  assert.match(styles, /\.v2-page \.v2-footer-branding\s*\{[^}]*justify-items: center;[^}]*text-align: center;/s);
  assert.match(styles, /\.v2-page \.v2-footer-links a,\s*\.v2-page \.v2-footer-links \.statistics-settings button\s*\{[^}]*min-height: 2\.75rem;[^}]*font-size: 0\.86rem;[^}]*text-underline-offset: 0\.25rem;/s);
  assert.match(styles, /\.v2-page \.v2-footer-inner\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*justify-items: center;/s);
  assert.equal([...styles.matchAll(/\.v2-page \.v2-footer-inner\s*\{/g)].length, 1, "Footer bleibt auch auf Desktop einspaltig");
  assert.match(styles, /\.v2-page \.v2-footer-links\s*\{[^}]*justify-content: center;/s);
  assert.equal([...styles.matchAll(/\.v2-page \.v2-footer-links\s*\{/g)].length, 2, "Nur gemeinsamer Listenreset und zentrierte Footerlinks, kein Desktop-Rechtsanschlag");
  assert.match(instagram, /<span className="v2-instagram-icon" aria-hidden="true" \/>\s*<span>Instagram<\/span>/);
  assert.match(instagram, /aria-label="Instagram – öffnet in einem neuen Tab"/);
  assert.match(instagram, /rel="noopener noreferrer"/);
  assert.match(instagram, /siteTarget.isTest\s*\? siteContent.instagram.url/);
  assert.match(instagram, /target=instagram&position=\$\{position\}/);
  assert.match(footer, /<StatisticsSettings\s*\/>/);
});
