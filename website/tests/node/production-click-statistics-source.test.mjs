import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const websiteDirectory = path.resolve(testDirectory, "../..");
const readSource = (relativePath) => readFileSync(path.join(websiteDirectory, relativePath), "utf8");

test("Produktions-Klickhandler erlaubt nur freigegebene externe Ziele", () => {
  const source = readSource("hosting/click.php");

  assert.match(source, /\['target', 'position'\]/);
  assert.match(source, /'instagram' => 'https:\/\/www\.instagram\.com/);
  assert.doesNotMatch(source, /vinted|marketplace|productSlug/i);
  assert.match(source, /http_response_code\(400\)/);
  assert.match(source, /header\('Location: ' \./);
});

test("Tracking verwendet einen stabilen Lock und atomaren Austausch", () => {
  const source = readSource("hosting/_internal/tracking.php");

  assert.match(source, /CARMAJA_STATS_VERSION = 3/);
  assert.match(source, /CARMAJA_STATS_FILE/);
  assert.match(source, /flock\(\$lockHandle, \$lockType\)/);
  assert.match(source, /tempnam\(\s*dirname\(\$path\), '\.clicks-'/);
  assert.match(source, /rename\(\$temporaryPath, \$path\)/);
  assert.match(source, /'pageviews'/);
  assert.doesNotMatch(source, /vinted|marketplace|productSlug/i);
  assert.match(source, /CARMAJA_PAGEVIEW_SOURCES/);
  assert.doesNotMatch(source, /user.?agent|referer|referrer|\$_COOKIE/i);
});

test("Statistikbereich verlangt Apache Basic Auth und private Antwortheader", () => {
  const dashboard = readSource("hosting/statistik/index.php");
  const access = readSource("hosting/statistik/.htaccess");

  assert.match(access, /AuthType Basic/);
  assert.match(access, /AuthUserFile \/home\/www\/carmaja-production-auth\/statistik\.htpasswd/);
  assert.match(access, /Require valid-user/);
  assert.match(dashboard, /Cache-Control: private, no-store, max-age=0/);
  assert.match(dashboard, /X-Content-Type-Options: nosniff/);
  assert.match(dashboard, /noindex, nofollow, noimageindex/);
  assert.match(dashboard, /Content-Type: text\/html; charset=utf-8/);
  const view = readSource("hosting/statistik/dashboard.php");
  assert.match(view, /Website-Statistik/);
  assert.doesNotMatch(dashboard, /<script\s+src=/i);
  assert.match(view, /Seitenaufrufe/);
  assert.match(view, /Herkunft beim Einstieg/);
  assert.match(view, /Soziale Netzwerke/);
  for (const channel of ["Instagram", "Pinterest", "Facebook", "TikTok", "WhatsApp"]) {
    assert.ok(view.includes(`'${channel.toLowerCase()}' => '${channel}'`));
  }
  // Kanalnamen gehören nur zur Herkunft. Keine Plattformberichte oder externen Links.
  const outsideSources = view
    .replace(/\$sources = \[[\s\S]*?\];/, "")
    .replace(/<details class="report" id="sources">[\s\S]*?<div class="table-wrap"/, "");
  assert.doesNotMatch(outsideSources, /Instagram|Pinterest|Facebook|TikTok|WhatsApp/i);
  assert.doesNotMatch(view, /Externe Linkklicks|Beitragsvergleich|metricool|buffer|href=["']https?:[^"']*(?:instagram|pinterest|facebook|tiktok|whatsapp)/i);
});
