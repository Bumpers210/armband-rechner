import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const websiteDirectory = path.resolve(testDirectory, "..", "..");

async function source(relativePath) {
  return readFile(path.join(websiteDirectory, relativePath), "utf8");
}

async function assertOriginalBrandVariants(component) {
  const manifest = JSON.parse(await source("content/site-image-previews.json"));
  const brand = JSON.parse(await source("content/brand-image-sources.json"));
  assert.equal(manifest.logo.source, "/images/brand/carmaja-logo-transparent.png");
  for (const key of ["fallback", "pngSrcSet", "webpSrcSet"]) {
    assert.equal(brand[key], manifest.logo[key]);
  }
  assert.match(component, /import brandImage from "@\/content\/brand-image-sources\.json"/);
  assert.match(component, /src=\{brandImage\.fallback\}/);
  assert.match(component, /srcSet=\{brandImage\.pngSrcSet\}/);
  assert.match(component, /srcSet=\{brandImage\.webpSrcSet\}/);
}

test("die öffentliche Website hat die vorgesehenen eigenständigen Seiten", async () => {
  const routes = [
    ["app/page.tsx", 'canonical: "/"'],
    ["app/armbaender/page.tsx", 'canonical: "/armbaender/"'],
    ["app/ueber-mich/page.tsx", 'canonical: "/ueber-mich/"'],
    ["app/material-pflege/page.tsx", 'canonical: "/material-pflege/"'],
    ["app/kontakt/page.tsx", 'canonical: "/kontakt/"'],
  ];

  for (const [route, canonical] of routes) {
    const page = await source(route);
    assert.match(page, /export const metadata: Metadata/);
    assert.ok(page.includes(canonical), `${route} hat keine eigene Canonical-URL`);
    const body = route === "app/page.tsx" ? await source("app/boho/home.tsx") : page;
    assert.equal([...body.matchAll(/<h1(?:\s|>)/g)].length, 1, route);
  }
});

test("Navigation, Sitemap und Produktseiten bleiben erreichbar", async () => {
  const navigation = await source("content/site-content.ts");
  const header = await source("components/site-header.tsx");
  const sitemap = await source("app/sitemap.ts");
  const productList = await source("components/product-list.tsx");
  const detail = await source("app/armbaender/[slug]/page.tsx");

  for (const href of [
    'href: "/armbaender/"',
    'href: "/ueber-mich/"',
    'href: "/material-pflege/"',
    'href: "/kontakt/"',
  ]) {
    assert.ok(navigation.includes(href), `Navigationseintrag fehlt: ${href}`);
  }

  assert.match(header, /aria-current=/);
  assert.match(header, /data-active=/);
  assert.match(header, /pathname\.startsWith\("\/armbaender\/"\)/);
  assert.match(header, /event\.key === "Escape"/);
  await assertOriginalBrandVariants(header);
  assert.match(header, /className="v2-brand-primary">\{brandRemainder\}/);
  assert.match(sitemap, /ueber-mich/);
  assert.match(sitemap, /material-pflege/);
  assert.match(sitemap, /kontakt/);
  assert.match(productList, /ProductImageGallery/);
  assert.match(detail, /ProductImageGallery/);
});

test("Produktkarten sind als eigenständige Bereiche klar abgegrenzt", async () => {
  const styles = await source("app/site.css");

  assert.match(
    styles,
    /\.v2-page \.product-card \{[\s\S]*?overflow: hidden;[\s\S]*?border: 1px solid var\(--v2-line\);[\s\S]*?background: var\(--v2-surface\);[\s\S]*?box-shadow:/,
  );
  assert.match(
    styles,
    /\.v2-page \.product-card-copy \{[\s\S]*?padding: 1\.35rem 1\.35rem 1\.5rem;/,
  );
});

test("gemeinsame Kontakt- und Armbänder-Weiterleitungen bleiben einheitlich", async () => {
  const home = await source("app/boho/home.tsx");
  const materials = await source("app/material-pflege/page.tsx");
  const contact = await source("app/kontakt/page.tsx");
  const layout = await source("app/layout.tsx");
  const footer = await source("components/site-footer.tsx");
  const instagram = await source("components/instagram-link.tsx");
  const styles = await source("app/site.css");

  assert.doesNotMatch(home, /Handarbeit und Materialien|Persönliche Anfragen/);
  assert.doesNotMatch(materials, /BraceletGallery|siteContent\.gallery/);
  assert.match(contact, /ContactEmailLink className="v2-contact-card"/);
  assert.match(footer, /className="v2-brand"/);
  await assertOriginalBrandVariants(footer);
  assert.match(footer, /className="v2-brand-primary">armaja</);
  assert.doesNotMatch(layout, /persistent-bracelet-flag/);
  assert.match(home, /href="\/armbaender\/" className="boho-cta"/);
  assert.match(await source("app/boho/shelf.tsx"), /href="\/armbaender\/" className="boho-all"/);
  assert.match(instagram, /v2-instagram-icon/);
  assert.match(instagram, /aria-label="Instagram/);
  assert.doesNotMatch(instagram, /\{siteContent\.instagram\.label\}/);
  assert.match(styles, /\.v2-contact-card\s*\{[\s\S]*text-decoration: none/);
  assert.match(styles, /\.products-intro-inner\s*\{\s*max-width: none/);
});

test("das gerenderte Frontend enthält keine Vinted-Verweise mehr", async () => {
  const frontendFiles = [
    "app/page.tsx",
    "app/boho/home.tsx",
    "app/boho/sunstone.tsx",
    "app/boho/shelf.tsx",
    "app/armbaender/page.tsx",
    "app/armbaender/[slug]/page.tsx",
    "app/ueber-mich/page.tsx",
    "app/material-pflege/page.tsx",
    "app/kontakt/page.tsx",
    "app/layout.tsx",
    "app/site.css",
    "components/site-header.tsx",
    "components/site-footer.tsx",
    "components/product-list.tsx",
    "content/site-content.ts",
  ];

  for (const file of frontendFiles) {
    const text = await source(file);
    assert.doesNotMatch(text, /vinted/i, `${file} enthält noch einen Vinted-Verweis`);
  }
});
