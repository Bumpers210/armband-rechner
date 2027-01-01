<?php

declare(strict_types=1);
if (!defined('CARMAJA_STATISTICS_CONTEXT')) { http_response_code(404); exit; }
try { $period = cs_period($_GET); }
catch (InvalidArgumentException $error) {
    http_response_code(400);
    echo '<!doctype html><html lang="de"><meta charset="utf-8"><title>Zeitraum prüfen</title><p>'
        . cs_escape($error->getMessage()) . '</p><a href="./">Zur Statistik</a></html>';
    return;
}
$days = cs_days($period['start'], $period['end']);
$today = $period['today']->format('Y-m-d');
$includesToday = in_array($today, $days, true);
$previousDays = cs_days($period['previous'], $period['start']);
$range = $period['start']->format('d.m.Y') . ' bis ' . $period['end']->modify('-1 day')->format('d.m.Y');
$previousRange = $period['previous']->format('d.m.Y') . ' bis ' . $period['start']->modify('-1 day')->format('d.m.Y');
$allowTest = getenv('CARMAJA_STATS_PREVIEW') === 'test' && PHP_SAPI === 'cli-server';
$business = cs_snapshot('CARMAJA_STATS_COMMERCE_FILE', 'commerce', $allowTest);
if (PHP_SAPI !== 'cli' && PHP_SAPI !== 'cli-server' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    require_once __DIR__ . '/live-commerce.php';
    $business = cs_refresh_commerce(CS_LIVE_COMMERCE_CACHE, CS_LIVE_WEBROOT, 'cs_read_live_commerce');
}
$google = cs_snapshot('CARMAJA_STATS_GOOGLE_FILE', 'google', $allowTest);
$origin = cs_snapshot('CARMAJA_STATS_SOURCE_META_FILE', 'origin');
$trackingStatus = 'missing';
try {
    if (!is_file(carmaja_stats_file_path())) { $stats = carmaja_empty_stats(); }
    else { $stats = cs_public_view_stats(@carmaja_read_stats()); $trackingStatus = 'partial'; }
} catch (Throwable) { $stats = carmaja_empty_stats(); $stats['_status'] = 'error'; $trackingStatus = 'error'; }
if ($origin['status'] === 'error') { $stats['_status'] = 'error'; $trackingStatus = 'error'; }
$pageViews = cs_views($stats, $days);
require_once dirname(__DIR__) . '/_internal/daily-visitors.php';
$visitorData = cdv_empty();
$visitorStatus = 'missing';
try {
    $visitorPath = cdv_private_path(getenv('CARMAJA_DAILY_VISITORS_FILE')
        ?: '/home/www/carmaja-production-stats-maintenance/dashboard-cache/daily-visitors.json', carmaja_page_root());
    $visitorData = cdv_read($visitorPath);
} catch (Throwable) { $visitorStatus = 'error'; }
$views = cdv_metric($visitorData, $days);
$previousViews = cdv_metric($visitorData, $previousDays);
if ($visitorStatus === 'error') { $views['status'] = $previousViews['status'] = 'error'; }
$productHistory = ($_GET['productViews'] ?? '') === 'history';
$productBaseline = null;
$productBaselineError = false;
try {
    $productBaseline = cs_product_views_baseline(getenv('CARMAJA_STATS_PRODUCT_VIEWS_BASELINE')
        ?: '/home/www/carmaja-production-stats-maintenance/dashboard-cache/product-views-baseline.json');
} catch (RuntimeException) {
    $productBaselineError = true;
}
[$productStats, $productDays] = $productBaseline !== null && !$productHistory
    ? cs_product_views_since($stats, $days, $productBaseline) : [$stats, $days];
$orders = cs_business($business, $days, 'orders');
$revenue = cs_business($business, $days, 'netGoodsMinor');
$checkouts = cs_business($business, $days, 'checkouts');
$catalogStatus = 'ok';
try { $catalog = cs_catalog($business); }
catch (Throwable) { $catalog = []; $catalogStatus = 'error'; }
$productQuery = is_string($_GET['product'] ?? null) ? mb_substr($_GET['product'], 0, 120) : '';
$availabilityFilter = in_array($_GET['availability'] ?? '', ['available', 'unavailable', 'disabled', 'unpublished', 'unknown'], true) ? $_GET['availability'] : '';
$sort = in_array($_GET['sort'] ?? '', ['name', 'views', 'units', 'revenue', 'starts'], true) ? $_GET['sort'] : 'views';
if (isset($_GET['sort']) && $_GET['sort'] !== $sort) { unset($_GET['sort']); }
$productRows = [];
foreach ($catalog as $id => $product) {
    $product['id'] = $id;
    $product['views'] = cs_product_views($productStats, $productDays, $product);
    $product['starts'] = cs_business($business, $days, 'starts', $id);
    $product['units'] = cs_business($business, $days, 'units', $id);
    $product['revenue'] = cs_business($business, $days, 'netGoodsMinor', $id);
    if (($product['published'] ?? true) === false) { $product['availability'] = 'unpublished'; }
    if ($productQuery !== '' && !str_contains(mb_strtolower($product['name'] . ' ' . ($product['sku'] ?? '') . ' ' . ($product['searchTerms'] ?? '')), mb_strtolower($productQuery))) { continue; }
    if ($availabilityFilter !== '' && ($product['availability'] ?? 'unknown') !== $availabilityFilter) { continue; }
    $productRows[] = $product;
}
usort($productRows, static function ($a, $b) use ($sort) {
    if ($sort !== 'name') {
        $comparison = ($b[$sort]['value'] ?? -1) <=> ($a[$sort]['value'] ?? -1);
        if ($comparison !== 0) { return $comparison; }
    }
    return strnatcasecmp($a['name'], $b['name']);
});
$daily = [];
foreach ($days as $day) {
    $daily[] = [
        'day' => $day,
        'products' => cs_all_product_views($stats, [$day])['value'],
        'views' => cdv_metric($visitorData, [$day])['value'],
        'orders' => cs_business($business, [$day], 'orders')['value'],
    ];
}
$sources = ['google' => 'Google', 'instagram' => 'Instagram', 'pinterest' => 'Pinterest',
    'facebook' => 'Facebook', 'tiktok' => 'TikTok', 'whatsapp' => 'WhatsApp',
    'other-social' => 'Weitere Netzwerke', 'marketing' => 'Marketinglinks',
    'other-search' => 'Andere Suchmaschinen', 'referral' => 'Andere Websites', 'direct-unknown' => 'Direkt oder unbekannt'];
$availabilityLabels = ['available' => 'Kaufbar', 'unavailable' => 'Aktuell nicht verfügbar', 'disabled' => 'Verkauf deaktiviert', 'unpublished' => 'Nicht veröffentlicht'];
$timelineChart = array_slice($daily, -90);
$visitorDays = array_keys($visitorData['days']);
$visitorDate = isset($visitorPath) && is_file($visitorPath) ? @filemtime($visitorPath) : false;
$missing = ['value' => null, 'status' => 'missing'];
$cartAdditions = cs_business($business, $days, 'cartAdditions');
$cartRejections = cs_business($business, $days, 'cartRejections');
$confirmedStarts = cs_business($business, $days, 'confirmedStarts');
$insights = cs_insights($business, $days);
if ($views['value'] !== null && $views['value'] < 20 && count($insights) < 3) {
    $insights[] = cs_number($views['value']) . ' Besuchertage an ' . count(array_intersect($visitorDays, $days)) . ' von '
        . count($days) . ' Tagen mit Daten. Die Basis ist klein. Erfassung prüfen und einen längeren Zeitraum ansehen.';
}
$excluded = $business['data']['operatorTestExcludedCount'] ?? (
    ($origin['data']['commerce']['operatorTestFilterConfirmed'] ?? false) ? (int) ($origin['data']['commerce']['excludedCount'] ?? 0) : 0);
$businessDate = $business['data']['generatedAt'] ?? null;
$websiteDate = $origin['data']['website']['sourceUpdatedAt'] ?? null;
if ($websiteDate === null && $trackingStatus === 'partial') {
    $modified = @filemtime(carmaja_stats_file_path());
    $websiteDate = $modified === false ? null : date(DATE_ATOM, $modified);
}
$previewScenario = PHP_SAPI === 'cli-server' && is_string($_GET['scenario'] ?? null) ? $_GET['scenario'] : null;

function cs_value(array $metric, bool $money = false): string { return $metric['value'] === null ? CS_LABELS[$metric['status']] : cs_number($metric['value'], $money); }
function cs_display_value(array $metric, bool $money = false): string
{
    return cs_value($metric, $money);
}
function cs_missing_cell(): string
{
    return '<span aria-hidden="true">—</span><span class="sr-only">Keine Daten</span>';
}
function cs_preserve(array $names): void {
    global $previewScenario;
    if ($previewScenario !== null) {
        echo '<input type="hidden" name="scenario" value="' . cs_escape($previewScenario) . '">';
    }
    foreach ($names as $name) { if (is_string($_GET[$name] ?? null)) { echo '<input type="hidden" name="' . cs_escape($name) . '" value="' . cs_escape($_GET[$name]) . '">'; } }
}

function cs_period_href(int $length, ?string $scenario, bool $productHistory): string
{
    return '?' . http_build_query(array_filter([
        ...array_filter(array_intersect_key($_GET, array_flip(['product', 'availability', 'sort'])), 'is_string'),
        'period' => $length, 'scenario' => $scenario, 'productViews' => $productHistory ? 'history' : null,
    ], static fn ($value) => $value !== null));
}
?>
<!doctype html><html lang="de"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow,noimageindex">
<title>Website-Statistik | Carmaja-Perlen</title>
<style>
:root {
  color-scheme: light;
  font-family: system-ui, sans-serif;
  color: #252e28;
  background: #f5f3ed;
  --green: #314837;
  --quiet: #505c52;
  --line: #d9ded4;
  --paper: #fffefa;
}
* { box-sizing: border-box; }
body { margin: 0; line-height: 1.5; }
main { width: min(calc(100% - 2rem), 66rem); margin: auto; padding: 2.4rem 0 4rem; }
h1, h2 { margin: 0 0 .75rem; color: var(--green); font: 500 1.7rem/1.2 Georgia, serif; }
h1 { font-size: clamp(2.25rem, 5vw, 3.4rem); }
h3 { font-size: 1.05rem; }
section { margin-top: 2rem; scroll-margin-top: 1rem; }
h2 { scroll-margin-top: 1rem; }
a { color: var(--green); text-underline-offset: .2em; }
small, .note { display: block; color: var(--quiet); font-size: .875rem; }
.brand { font: 1rem Georgia, serif; margin: 0 0 .65rem; }
.period-bar, .period-bar nav { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.period-bar { justify-content: space-between; column-gap: 1rem; }
.period-bar p { margin: .35rem 0; font-weight: 600; }
.period-bar a { min-height: 44px; display: inline-flex; align-items: center; padding: .4rem .75rem; border-radius: .45rem; }
.period-bar a { border: 1px solid var(--line); background: var(--paper); text-decoration: none; }
.period-bar [aria-current] { background: var(--green); color: white; border-color: var(--green); }
header details { margin-top: .2rem; }
.summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .85rem; }
.card, .trend { background: var(--paper); padding: 1.1rem; border: 1px solid var(--line); border-radius: .6rem; }
.card strong { display: block; font-size: clamp(1.65rem, 4vw, 2.5rem); color: var(--green); line-height: 1.2; margin: .25rem 0; }
.notice { padding: .8rem 1rem; background: #e7eddf; border-radius: .4rem; }
form { display: flex; gap: .75rem; align-items: end; flex-wrap: wrap; margin: .3rem 0 .8rem; }
label { display: grid; gap: .25rem; font-size: .9rem; }
input, select, button { font: inherit; min-height: 44px; padding: .45rem .65rem; border: 1px solid #83917f; border-radius: .35rem; max-width: 100%; background: var(--paper); color: inherit; }
button { background: var(--green); color: white; cursor: pointer; }
:focus-visible { outline: 3px solid #785115; outline-offset: 2px; }
.table-wrap { position: relative; overflow: auto; border: 1px solid var(--line); border-radius: .4rem; max-width: 100%; }
.table-wrap.catalog, .table-wrap.source-table { max-height: 25rem; }
table { border-collapse: collapse; background: var(--paper); width: 100%; font-size: .9rem; }
th, td { padding: .65rem .8rem; text-align: right; border-bottom: 1px solid var(--line); vertical-align: top; }
th:first-child, td:first-child, .empty { text-align: left; }
thead { background: #e9eee5; }
.catalog thead th, .source-table thead th { position: sticky; top: 0; background: #e9eee5; }
.source-table table { min-width: 43rem; font-variant-numeric: tabular-nums; }
.source-table th { white-space: nowrap; }
.source-table th[scope="row"] { position: sticky; left: 0; background: var(--paper); }
.source-table thead th:first-child { left: 0; z-index: 1; }
tr:last-child td { border-bottom: 0; }
.stats-extra { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: .6rem; }
.stats-extra p { margin: 0; padding: .8rem; background: var(--paper); }
.number-list { margin: .5rem 0; }
.number-list > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .75rem; padding: .6rem 0; border-bottom: 1px solid var(--line); }
.number-list dd { margin: 0; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.trend { display: flex; flex-wrap: wrap; align-items: center; margin-top: 1rem; padding: 1rem 1.35rem 0; border-radius: .85rem; }
.trend h2 { margin: 0 auto 0 0; font-size: 1.45rem; }
.trend label { padding: .6rem .8rem; cursor: pointer; border-radius: .5rem; min-height: 44px; align-items: center; }
.trend input:checked + label { background: #e4ecdf; color: var(--green); font-weight: 600; }
.trend input:focus-visible + label { outline: 2px solid var(--green); }
.trend figure, .trend details { order: 1; width: 100%; min-width: 0; margin: 0; }
.trend figure { display: none; }
.trend input:checked + label + figure { display: block; }
.trend summary { width: fit-content; font-size: .88rem; }
.trend figcaption { color: var(--quiet); font-size: .85rem; margin-top: .55rem; }
.plot { display: flex; position: relative; height: 8rem; margin: 1.4rem 1.25rem 2rem 2.6rem; border-block: 1px solid var(--line); }
.plot svg { position: absolute; width: 100%; height: 100%; }
.plot .tick { position: absolute; right: calc(100% + .55rem); transform: translateY(50%); }
.plot .mid { position: absolute; width: 100%; border-top: 1px dashed var(--line); }
.plot .tick, .plot time { color: var(--quiet); font-size: .76rem; font-variant-numeric: tabular-nums; }
.plot-day { position: relative; flex: 1; cursor: crosshair; -webkit-tap-highlight-color: transparent; }
.plot-day time, .plot-day i, .plot-day b { position: absolute; left: 50%; transform: translateX(-50%); }
.plot-day time { top: calc(100% + .45rem); }
.plot-day i { width: .5rem; height: .5rem; margin-bottom: -.25rem; border-radius: 50%; background: #38644d; }
.plot-day.gap { background: repeating-linear-gradient(130deg,#f1f1ec 0 3px,transparent 3px 7px); }
.plot-day b { display: none; width: max-content; max-width: 9rem; text-align: center; line-height: 1.4; top: -.8rem; padding: .3rem .6rem; background: var(--green); color: white; border-radius: .45rem; font-size: .84rem; font-weight: 500; }
.plot-day.left b { left: 0; transform: none; }
.plot-day.right b { left: auto; right: 0; transform: none; }
:is(.plot-day:hover, .plot:not(:hover) .plot-day:focus) { box-shadow: inset 0 0 0 10rem #48684118; z-index: 1; }
:is(.plot-day:hover, .plot:not(:hover) .plot-day:focus) b { display: block; pointer-events: none; }
:is(.plot-day:hover, .plot:not(:hover) .plot-day:focus) i { outline: 3px solid #b1c7b1; }
@media (max-width: 800px) {
  .trend { padding: .85rem .75rem 0; }
  .trend h2 { width: 100%; margin-bottom: .35rem; }
  .trend label { flex: 1 1 30%; padding: .4rem .15rem; text-align: center; font-size: .8rem; }
  .plot { height: 6.5rem; margin-right: .9rem; margin-left: 2.1rem; }
  .plot-day i { width: .32rem; height: .32rem; margin-bottom: -.16rem; }
  .plot-day time.minor { display: none; }
}
.traffic-key { margin-top: .45rem; color: var(--quiet); font-size: .8rem; }
details { margin-top: .65rem; }
summary { cursor: pointer; min-height: 44px; padding-block: .6rem; font-weight: 600; color: var(--green); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 600px) {
  main { padding-top: 1.4rem; }
  .summary { grid-template-columns: 1fr; gap: .5rem; }
  .summary .card { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .1rem .7rem; padding: .75rem; }
  .summary .card small { grid-column: 1 / -1; }
  .summary .card strong { margin: 0; }
  .catalog table { min-width: 29rem; }
}
@media (min-width: 970px) { .summary { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
.card { display: flex; flex-direction: column; font-variant-numeric: tabular-nums; min-width: 0; overflow-wrap: anywhere; }
.card > span { font-weight: 600; min-height: 3em; }
.card strong { font-size: clamp(1.3rem, 2.2vw, 2rem); margin-block: .6rem; }
.card strong.unavailable { color: var(--quiet); font-size: 1.05rem; }
.card small { margin-top: auto; }
.notice li + li { margin-top: .6rem; }
.notice ol { padding-left: 1.3rem; margin: .3rem 0; }
.table-wrap table { font-variant-numeric: tabular-nums; }
.table-wrap th:first-child { min-width: 8rem; }
.table-wrap td { min-width: 6rem; }
.catalog th:first-child { position: sticky; left: 0; background: var(--paper); max-width: 12rem; overflow-wrap: anywhere; }
.catalog thead th:first-child { z-index: 1; }
.number-list dd { max-width: 55vw; overflow-wrap: anywhere; }
label { min-width: 0; max-width: 100%; }
@media (max-width: 600px) {
  .summary .card { grid-template-columns: minmax(0, 1fr) minmax(0, 42%); }
  .card > span { min-height: auto; }
  .card strong { text-align: right; }
  .card strong.unavailable { font-size: .94rem; }
  .catalog th:first-child { max-width: 8rem; }
  .number-list dd { max-width: 42vw; }
}
main { max-width: 57rem; padding-top: 1.8rem; }
h1 { font-size: clamp(2rem,4vw,2.7rem); }
.brand { color: #53644f; letter-spacing: .06em; }
.glance, .notice { margin-top: 1rem; border-radius: .85rem; padding: 1.1rem 1.35rem; }
.glance { background: var(--green); color: white; }
.glance small { color: #e4ecdf; margin-top: .75rem; }
.facts { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .75rem; margin: 0; }
.facts div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }
.facts dd { margin: 0; font-size: 1.65rem; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
.facts dt { font-size: .9rem; margin-top: .2rem; }
.notice h2 { font-size: 1.45rem; margin-bottom: .2rem; }
.notice p { margin: .25rem 0 0; }
.reports { margin-top: 1.4rem; border-top: 1px solid #c9cfc5; }
.report { margin-top: 0; border-bottom: 1px solid #c9cfc5; scroll-margin-top: 1rem; }
.report > summary { display: flex; justify-content: space-between; align-items: center; gap: .6rem; padding: .85rem .25rem; font-weight: 600; }
.report > summary::-webkit-details-marker { display: none; }
.report > summary::after { content: '+'; font-size: 1.3rem; line-height: 1; }
.report[open] > summary::after { content: '−'; }
.report[open] { padding-bottom: 1rem; }
.report[open] > summary { color: #25392a; }
@media (max-width: 760px) {
  .glance, .notice { padding: .95rem; }
  .facts { grid-template-columns: 1fr; gap: .45rem; }
  .facts div { flex-direction: row; align-items: center; justify-content: space-between; gap: .5rem; }
  .facts dt { margin: 0; }
  .facts dd { font-size: 1.1rem; text-align: right; }
}
</style></head><body><main>
<header>
  <p class="brand">Carmaja Perlen</p>
  <h1>Dein Shop im Überblick</h1>
  <?php if ($allowTest): ?><p class="notice">Vorschau mit Testdaten.</p><?php endif; ?>
  <div class="period-bar">
    <p><?= cs_escape($range) ?><?= $includesToday ? ' · Heute (laufend)' : '' ?></p>
    <nav aria-label="Zeitraum">
      <?php foreach ([7, 28, 90] as $length): ?>
      <a href="<?= cs_escape(cs_period_href($length, $previewScenario, $productHistory)) ?>" <?= $period['preset'] === (string) $length ? 'aria-current="true"' : '' ?>><?= $length ?> Tage</a>
      <?php endforeach; ?>
    </nav>
  </div>
  <details <?= $period['preset'] === 'custom' ? 'open' : '' ?>>
    <summary>Eigenen Zeitraum wählen</summary>
    <form method="get">
      <?php cs_preserve(['productViews', 'product', 'availability', 'sort']); ?>
      <input type="hidden" name="period" value="custom">
      <label>Von<input type="date" name="from" value="<?= $period['start']->format('Y-m-d') ?>" max="<?= $today ?>" required></label>
      <label>Bis<input type="date" name="to" value="<?= $period['end']->modify('-1 day')->format('Y-m-d') ?>" max="<?= $today ?>" required></label>
      <button>Anzeigen</button>
    </form>
  </details>
</header>
<?php
$shopDays = count(array_intersect($days, array_keys($business['data']['days'] ?? [])));
$measuredDays = count(array_filter($days, static fn ($day) => isset($stats['days'][$day]['pageviews'])));
$recorded = cs_all_product_views($stats, $days);
?>
<section class="glance" aria-label="Dein Shop">
  <dl class="facts">
    <div><dt>Armbandseiten aufgerufen</dt><dd><?= cs_escape(cs_value($recorded)) ?></dd></div>
    <div><dt>Bezahlte Bestellungen</dt><dd><?= cs_escape(cs_value($orders)) ?></dd></div>
    <div><dt>Umsatz ohne Versand</dt><dd><?= cs_escape(cs_value($revenue, true)) ?></dd></div>
  </dl>
  <?php if (($localPreviewRefreshFailed ?? false) || $origin['status'] === 'error' || $business['status'] === 'error' || $trackingStatus === 'error'): ?>
    <small role="status">Die Aktualisierung ist fehlgeschlagen. Unter „Datenstand“ siehst du die letzten verfügbaren Zahlen.</small>
  <?php elseif ($shopDays !== $period['length'] || $measuredDays !== $period['length'] || $includesToday || $orders['status'] !== 'ok'): ?>
    <small>Unvollständig · <?= $shopDays === $measuredDays ? 'Shopdaten für ' . $shopDays . ' von ' . count($days) . ' Tagen' :
      'Aufrufe für ' . $measuredDays . ', Bestellungen für ' . $shopDays . ' von ' . count($days) . ' Tagen' ?><?= $businessDate ? ' · Stand ' . cs_escape(cs_time($businessDate)) : '' ?></small>
  <?php endif; ?>
</section>

<section class="trend" id="timeline" aria-labelledby="trend-title">
  <h2 id="trend-title">Tag für Tag</h2>
  <?php
  $count = count($timelineChart);
  $labels = [0, (int) floor(($count - 1) / 2), $count - 1];
  $minor = $count >= 7 ? [(int) floor($count / 4), (int) floor(3 * $count / 4)] : [];
  foreach (['products'=>'Aufrufe', 'views'=>'Besucher', 'orders'=>'Bestellungen'] as $field => $title):
      $chart = cs_daily_chart(array_column($timelineChart, $field));
  ?>
  <input class="sr-only" type="radio" name="trend" id="trend-<?= $field ?>" <?= $field === 'products' ? 'checked' : '' ?>>
  <label for="trend-<?= $field ?>"><?= $title ?></label>
  <figure>
    <figcaption>
      <?= ['products'=>'Aufrufe der Armbandseiten', 'views'=>'Besucher pro Tag', 'orders'=>'Bezahlte Bestellungen'][$field] ?>
      <?= count($daily) > $count ? ' · Letzte 90 Tage der Auswahl' : '' ?>
      <?= !$chart ? ' · Keine Daten' : ($chart['gaps'] ? ' · Schraffiert bedeutet „keine Daten“.' : '') ?>
    </figcaption>
    <?php if ($chart):
        $top = $chart['top'];
    ?>
    <div class="plot">
      <span class="tick" style="bottom:100%"><?= cs_number($top) ?></span>
      <?php if ($top > 1): $mid = round(100 * intdiv($top, 2) / $top, 2); ?>
      <span class="tick" style="bottom:<?= $mid ?>%"><?= cs_number(intdiv($top, 2)) ?></span>
      <span class="mid" style="bottom:<?= $mid ?>%"></span>
      <?php endif; ?>
      <span class="tick" style="bottom:0">0</span>
      <svg viewBox="0 0 <?= $count ?> 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="<?= $chart['line'] ?>" stroke="#38644d" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
      <?php foreach ($timelineChart as $i => $row):
          $point = $chart['points'][$i];
          $delta = $point['change'];
          $date = cs_date($row['day'])->format('d.m.');
          $edge = ($i + .5) / $count;
          $hint = '';
          if ($delta !== null) {
              $hint = $delta === 0 ? 'wie am Vortag' : ($delta > 0 ? '+' : '') . cs_number($delta) . ' zum Vortag';
          }
      ?>
      <span class="plot-day <?= $edge < .4 ? 'left' : ($edge > .6 ? 'right' : '') ?><?= $point['height'] === null ? ' gap' : '' ?>" tabindex="-1">
        <?php if ($point['height'] !== null): ?><i style="bottom:<?= $point['height'] ?>%"></i><?php endif; ?>
        <b><?= $date ?> · <?= cs_number($row[$field]) ?><?php if ($hint !== ''): ?><br><?= cs_escape($hint) ?><?php endif; ?></b>
        <?php if (in_array($i, $labels, true) || in_array($i, $minor, true)): ?>
        <time class="<?= in_array($i, $labels, true) ? '' : 'minor' ?>" datetime="<?= $row['day'] ?>"><?= $date ?></time>
        <?php endif; ?>
      </span>
      <?php endforeach; ?>
    </div>
    <?php endif; ?>
  </figure>
  <?php endforeach; ?>
  <details>
    <summary>Tageszahlen ansehen</summary>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tagesverlauf, seitlich scrollbar">
      <table>
        <thead><tr><th scope="col">Tag</th><th scope="col">Armbandaufrufe</th><th scope="col">Tagesbesucher</th><th scope="col">Bestellungen</th></tr></thead>
        <tbody>
          <?php foreach ($daily as $row): ?>
          <tr>
            <th scope="row"><time datetime="<?= cs_escape($row['day']) ?>"><?= cs_date($row['day'])->format('d.m.Y') ?></time><?= $row['day'] === $today ? ' · Heute' : '' ?></th>
            <?php foreach (['products', 'views', 'orders'] as $field): ?><td><?= $row[$field] === null ? 'Keine Daten' : cs_number($row[$field]) ?></td><?php endforeach; ?>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </details>
</section>

<?php if ($insights): ?>
<section class="notice" aria-labelledby="insights">
  <h2 id="insights">Was fällt auf?</h2>
  <p><?= cs_escape($insights[0]) ?></p>
  <?php if (count($insights) > 1): ?>
  <details><summary>Weitere Hinweise</summary>
    <?php foreach (array_slice($insights, 1) as $hint): ?><p><?= cs_escape($hint) ?></p><?php endforeach; ?>
  </details>
  <?php endif; ?>
</section>
<?php endif; ?>
<div class="reports">
<details class="report" id="funnel"><summary>Wie weit kommen die Kunden?</summary>
  <p>Getrennte Zählungen. Ein direkter Einstieg auf einer Armbandseite ist möglich.
    Wie viele einzelne Besuche zur nächsten Stufe führen oder abbrechen, ist nicht erfasst.</p>
  <dl class="number-list">
    <?php foreach ([
        ['Shop besucht · Besuchertage', $views],
        ['Armband angesehen · Seitenaufrufe', cs_all_product_views($stats, $days)],
        ['Armband in den Warenkorb gelegt', $cartAdditions],
        ['Bestellvorgang begonnen · Zahlungsseite bereitgestellt', $checkouts],
        ['Zahlung bestätigt · Bestellungen nach Bestätigungstag', $orders],
    ] as [$label, $metric]): ?>
    <div><dt><?= $label ?></dt><dd><?= cs_escape(cs_value($metric)) ?><?= $metric['value'] !== null && $metric['status'] !== 'ok' ? ' (Teilsumme)' : '' ?></dd></div>
    <?php endforeach; ?>
  </dl>
  <?php if (isset($business['data']['cartAdditionsSince'])): ?>
  <p class="note">Warenkorb ab <?= cs_escape($business['data']['cartAdditionsSince']) ?> · Jede gespeicherte Änderung,
    bei der mindestens eine Artikelmenge steigt, zählt einmal. Auch Mengenänderungen im Warenkorb zählen dazu.</p>
  <p class="note">Separat erfasste Ablehnungen wegen Versions- oder Schlüsselkonflikt ·
    <?= cs_escape(cs_value($cartRejections)) ?><?= $cartRejections['value'] !== null && $cartRejections['status'] !== 'ok' ? ' (Teilsumme)' : '' ?>.
    Jeder Konflikt zählt einmal je Anfrage. Ungültige Eingaben und Überschreitungen des Mengenlimits bleiben ungezählt.</p>
  <?php elseif (!empty($business['data']['cartAdditionsUnavailable'])): ?>
  <p class="note">Die Warenkorbzahlen sind vorübergehend nicht verfügbar.</p>
  <?php endif; ?>
  <p class="note">Kaufquote, Bestellungen mit Besuchszuordnung und Bestellungen mit Herkunft · Nicht erfasst.
    Die Einwilligung erlaubt keine Verknüpfung eines Besuchs mit einem Kauf.</p>
  <h3>Was wurde aus den begonnenen Bestellvorgängen?</h3>
  <?php if ($confirmedStarts['value'] !== null && $checkouts['value'] > 0 && $confirmedStarts['status'] === 'ok' && $checkouts['status'] === 'ok'): ?>
  <p><?= cs_number($confirmedStarts['value']) ?> von <?= cs_number($checkouts['value']) ?> inzwischen bestätigt
    (<?= cs_rate($confirmedStarts['value'], $checkouts['value']) ?>) · Stand <?= cs_escape(cs_time($businessDate)) ?></p>
  <?php endif; ?>
  <p class="note">Nach Starttag. Späte SEPA-Bestätigungen aktualisieren diesen Stand. Offene Zahlungen können noch eintreffen.
    Eine Rückkehr zum Shop belegt weder Zahlung noch Abbruch.</p>
  <details>
    <summary>Zahlungsstatus ansehen</summary>
    <dl class="number-list">
      <?php foreach (['confirmedStarts' => 'Davon inzwischen bestätigt', 'open' => 'Zahlung offen', 'failed' => 'Fehlgeschlagen oder beendet', 'review' => 'Prüfung nötig', 'canceled' => 'Storniert · nach Bestätigungsdatum'] as $field => $label): ?>
      <div><dt><?= $label ?></dt><dd><?= cs_escape(cs_value(cs_business($business, $days, $field))) ?></dd></div>
      <?php endforeach; ?>
    </dl>
  </details>
</details>


<details class="report" id="sources"><summary>Woher kommen die Aufrufe?</summary>
  <p class="note">Soziale Netzwerke werden seit dem 31.12.2026 einzeln ausgewiesen. Der erste Tag ist unvollständig.
    Ältere Werte für Instagram bleiben erhalten. Markierte Links zählen einmal zur jeweiligen Quelle.
    Ohne erkennbare Herkunft kann auch ein geteilter Link als direkt oder unbekannt erscheinen.</p>
  <p class="note">Einstiege beim Laden einer Seite. Ein erneuter Aufruf kann erneut zählen.
    Besuche, Warenkorbaktionen, Käufe, Warenumsatz und Kaufquote je Quelle sind nicht erfasst.</p>
  <div class="table-wrap" tabindex="0" role="region" aria-label="Herkunft und Einstiege auf Armbandseiten">
    <table><thead><tr><th scope="col">Herkunft</th><th scope="col">Einstiege</th><th scope="col">Davon direkt auf Armbandseiten</th></tr></thead><tbody>
    <?php
    $landingStats = [];
    foreach ($days as $day) {
        if (isset($stats['days'][$day]['pageviews'])) {
            $landingStats['days'][$day]['pageviews'] = array_filter($stats['days'][$day]['pageviews'],
                static fn ($path) => preg_match('#^/armbaender/cp-\d{4}-\d{4}(?:-[a-z0-9-]+)?/$#D', $path), ARRAY_FILTER_USE_KEY);
        }
    }
    foreach ($sources as $key => $label): ?>
      <tr><th scope="row"><?= cs_escape($label) ?></th><td><?= cs_number(cs_entries($stats, $days, $key)) ?></td>
        <td><?= cs_number(cs_entries($landingStats, $days, $key)) ?></td></tr>
    <?php endforeach; ?>
    </tbody></table>
  </div>
  <details><summary>Markierte Links · Januar 2027</summary>
    <p class="note">Nur erkannte Einstiege im gewählten Zeitraum. Sie sind in den Kanalwerten enthalten.
      Ein Profil-Link lässt sich keinem einzelnen Beitrag zuordnen. Auch weitergeleitete Links tragen die Markierung.</p>
    <?php $linkRows = cs_link_entries($stats, array_reverse($days)); ?>
    <?php if (!$linkRows): ?>
      <p>Keine passenden Linkaufrufe nachgewiesen.</p>
    <?php else: ?>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Markierte Links nach Tag und Ziel">
        <table><thead><tr><th scope="col">Datum</th><th scope="col">Kanal</th><th scope="col">Link</th>
          <th scope="col">Einstiegsseite</th><th scope="col">Einstiege</th></tr></thead><tbody>
        <?php foreach ($linkRows as [$day, $channel, $label, $target, $count]): ?>
          <tr><th scope="row"><?= cs_date($day)->format('d.m.Y') ?></th><td><?= cs_escape($sources[$channel]) ?></td>
            <td><?= cs_escape($label) ?></td><td><?= cs_escape($target) ?></td><td><?= cs_number($count) ?></td></tr>
        <?php endforeach; ?>
        </tbody></table>
      </div>
    <?php endif; ?>
  </details>
  <details><summary>Herkunft pro Tag</summary>
  <p class="note">Bisherige Einstiegsaufrufe nach Herkunft; nicht nach Besuchern bereinigt.</p>
  <div class="table-wrap source-table" tabindex="0" role="region" aria-label="Herkunft beim Einstieg">
    <table>
      <thead>
        <tr><th scope="col">Datum</th><?php foreach ($sources as $label): ?><th scope="col"><?= cs_escape($label) ?></th><?php endforeach; ?></tr>
      </thead>
      <tbody>
        <?php foreach (array_reverse($daily) as $row): ?>
        <tr>
          <th scope="row"><time datetime="<?= cs_escape($row['day']) ?>"><?= cs_date($row['day'])->format('d.m.Y') ?></time><?= $row['day'] === $today ? ' · Heute' : '' ?></th>
          <?php foreach (array_keys($sources) as $key): ?>
          <?php $count = cs_entries($stats, [$row['day']], $key); ?>
          <td><?= $count === null ? cs_missing_cell() : cs_number($count) ?></td>
          <?php endforeach; ?>
        </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
  <?php if (in_array(null, array_column($daily, 'views'), true)): ?><div class="traffic-key">— Keine Daten</div><?php endif; ?>
  </details>
</details>

<details class="report" id="products" <?= $productQuery !== '' || $availabilityFilter !== '' || isset($_GET['sort']) || $productHistory ? 'open' : '' ?>><summary>Welche Armbänder werden angeschaut?</summary>
  <p class="note">Filter gelten nur für diese Tabelle. Aufrufe können sich wiederholen. Besuche je Armband, Warenkorbaktionen und frühere Verfügbarkeit sind nicht erfasst.</p>
  <p class="note">Gezählt werden Zahlungsseiten mit belegter Warenkorbposition für dieses Armband. Verkauft zählt Stücke einschließlich späterer Erstattungen.
    Die Verfügbarkeit entspricht dem Stand der Bestelldaten.</p>
  <?php if ($productBaselineError): ?>
  <p class="notice" role="status">Ausgangsstand für Armband-Aufrufe konnte nicht geladen werden.</p>
  <?php elseif ($productBaseline !== null): ?>
  <?php
    $productQueryKeys = ['period', 'from', 'to', 'product', 'availability', 'sort', 'scenario'];
    $productViewQuery = array_filter(array_intersect_key($_GET, array_flip($productQueryKeys)), 'is_string');
    if (!$productHistory) { $productViewQuery['productViews'] = 'history'; }
  ?>
  <p class="note">
    <?= $productHistory ? 'Aufrufe im gewählten Zeitraum' : 'Aufrufe seit ' . cs_escape(cs_time($productBaseline['generatedAt'])) ?>
    · <a href="<?= cs_escape('?' . http_build_query($productViewQuery) . '#products') ?>"><?= $productHistory ? 'Seit Neustart' : 'Mit früheren Aufrufen' ?></a>
  </p>
  <?php endif; ?>
  <details <?= $productQuery !== '' || $availabilityFilter !== '' || isset($_GET['sort']) ? 'open' : '' ?>>
    <summary>Filtern und sortieren</summary>
    <form method="get" action="#products">
      <?php cs_preserve(['period', 'from', 'to', 'productViews']); ?>
      <label>Armband suchen<input name="product" value="<?= cs_escape($productQuery) ?>" placeholder="Name oder Artikelnummer"></label>
      <label>Verfügbarkeit<select name="availability">
        <?php foreach (['' => 'Alle', 'available' => 'Kaufbar', 'unavailable' => 'Nicht verfügbar', 'disabled' => 'Deaktiviert', 'unpublished' => 'Nicht veröffentlicht', 'unknown' => 'Unbekannt'] as $key => $label): ?>
        <option value="<?= $key ?>" <?= $availabilityFilter === $key ? 'selected' : '' ?>><?= $label ?></option>
        <?php endforeach; ?>
      </select></label>
      <label>Sortieren nach<select name="sort">
        <?php foreach (['views' => 'Aufrufen', 'name' => 'Name', 'starts' => 'Zahlungsseiten', 'units' => 'Verkauften Stücken', 'revenue' => 'Warenumsatz'] as $key => $label): ?>
        <option value="<?= $key ?>" <?= $sort === $key ? 'selected' : '' ?>><?= $label ?></option>
        <?php endforeach; ?>
      </select></label>
      <button>Anwenden</button>
    </form>
  </details>
  <div class="table-wrap catalog" tabindex="0" role="region" aria-label="Armbandauswertung, seitlich scrollbar">
    <table>
      <thead><tr><th scope="col">Armband</th><th scope="col">Aufrufe</th><th scope="col">Zahlungsseiten</th><th scope="col">Verkauft</th><th scope="col">Umsatz</th><th scope="col">Verfügbarkeit</th></tr></thead>
      <tbody>
        <?php if ($productRows === []): ?>
        <tr><td colspan="6" class="empty"><?= $catalogStatus === 'error' ? 'Katalog konnte nicht geladen werden.' : ($catalog === [] ? 'Es sind keine Armbanddaten verfügbar.' : 'Kein Armband passt zum Filter.') ?></td></tr>
        <?php endif; ?>
        <?php foreach ($productRows as $product): ?>
        <tr>
          <th scope="row"><?= cs_escape($product['name']) ?><small><?= cs_escape($product['sku'] ?? '') ?></small></th>
          <td><?= cs_escape(cs_display_value($product['views'])) ?></td>
          <td><?= cs_escape(cs_display_value($product['starts'])) ?><?= $product['starts']['value'] !== null && $product['starts']['status'] !== 'ok' ? '<small>Teilsumme</small>' : '' ?></td>
          <td><?= cs_escape(cs_display_value($product['units'])) ?></td>
          <td><?= cs_escape(cs_display_value($product['revenue'], true)) ?></td>
          <td><?= cs_escape($availabilityLabels[$product['availability'] ?? ''] ?? 'Nicht erfasst') ?></td>
        </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</details>

<details class="report" id="overview"><summary>Alle Kennzahlen und Vergleich mit vorher</summary>
  <p class="note">Vergleich mit <?= cs_escape($previousRange) ?> · Berliner Zeit · <?= $includesToday ? 'Heute ist noch unvollständig.' : 'Nur abgeschlossene Tage.' ?></p>
  <p class="note">Stand der Bestellungen <?= cs_escape(cs_time($businessDate)) ?> · Seitenaufrufe <?= cs_escape(cs_time($websiteDate)) ?> ·
    Tageszählung <?= cs_escape(cs_time($visitorDate ? date(DATE_ATOM, $visitorDate) : null)) ?></p>
  <div class="summary">
    <?php foreach ([
        ['Gemessene Shopbesuche', $missing, $missing, false],
        ['Besuche mit Produktansicht', $missing, $missing, false],
        ['Besuche mit Warenkorbaktion', $missing, $missing, false],
        ['Bestätigte Bestellungen', $orders, cs_business($business, $previousDays, 'orders'), false],
        ['Warenumsatz', $revenue, cs_business($business, $previousDays, 'netGoodsMinor'), true],
    ] as [$label, $metric, $before, $money]): ?>
    <article class="card">
      <span><?= cs_escape($label) ?></span>
      <strong class="<?= $metric['value'] === null ? 'unavailable' : '' ?>"><?= cs_escape(cs_value($metric, $money)) ?></strong>
      <?php if ($metric['value'] !== null && ($metric['status'] !== 'ok' || $includesToday)): ?>
        <small><?= cs_escape(CS_LABELS[$metric['status'] === 'error' ? 'error' : 'partial']) ?></small>
      <?php endif; ?>
      <small><?= cs_escape(cs_comparison($includesToday ? [...$metric, 'status'=>'partial'] : $metric, $before, $money)) ?></small>
    </article>
    <?php endforeach; ?>
  </div>
  <?php if ($business['data'] !== null && $orders['status'] !== 'ok'): ?>
  <p class="notice">Bestelldaten für <?= count(array_intersect($days, array_keys($business['data']['days']))) ?> von <?= count($days) ?> Tagen vorhanden.
    Stand <?= cs_escape(cs_time($businessDate)) ?>. Auch die Verfügbarkeit und Zahlungszahlen beziehen sich auf diesen Stand.</p>
  <?php endif; ?>
  <div class="stats-extra">
    <p><span><?= $period['length'] === 1 ? 'Tagesbesucher' : 'Besuchertage' ?></span> <strong><?= cs_escape(cs_value($views)) ?></strong>
      <small>Vorher <?= cs_escape(cs_value($previousViews)) ?> · <?= count(array_intersect($visitorDays, $days)) ?> von <?= count($days) ?> Tagen mit Daten</small></p>
    <p><b><?= cs_escape(cs_value($pageViews)) ?></b> · Seitenaufrufe
      <small>Davon Armbandseiten im Zeitraum · <?= cs_escape(cs_value(cs_all_product_views($stats, $days))) ?></small></p>
    <p><b><?= cs_escape(cs_value($checkouts)) ?></b> · Zahlungsseiten
      <small>Davon bisher bestätigt · <?= cs_escape(cs_value($confirmedStarts)) ?></small></p>
  </div>
  <?php if ($views['status'] === 'missing'): ?><p class="note">Tagesbesucher: noch nicht erfasst.</p><?php endif; ?>
  <p class="note">Mit Einwilligung zählt jeder Browser einmal pro Berliner Kalendertag. Mehrere Besuche können zusammenfallen.
    Seitenaufrufe an <?= count(array_filter($days, static fn ($day) => isset($stats['days'][$day]['pageviews']))) ?> von <?= count($days) ?> Tagen erfasst.
    Besuchertage sind keine eindeutigen Personen. Neuladen zählt erneut als Aufruf. Aufrufe sind keine Besucher. Fehlende Tage bleiben offen.
    <?php if ($visitorDays): ?>Erster belegter Besuchertag am <?= cs_date(min($visitorDays))->format('d.m.Y') ?>.<?php endif; ?></p>
  <p class="note">Alle bestätigten Käufe zählen, auch ohne Website-Messung. Warenumsatz nach Erstattungen, ohne Versand.
    Bei Datenlücken zeigen wir nur belegte Teilsummen. <a href="#measurement">Messung und Datenstand</a></p>
  <?php if ($business['data'] !== null && ($business['data']['operatorTestFilterConfirmed'] ?? false) !== true): ?>
  <p class="note" role="status">Bestellungen und Umsatz vorläufig</p>
  <?php elseif ($business['status'] === 'partial'): ?>
  <p class="note" role="status">Bestellungen und Umsatz: älterer Datenstand</p>
  <?php endif; ?>
  <?php if ($includesToday && !isset($business['data']['days'][$today])): ?>
  <p class="note">Bestellungen und Umsatz für heute: keine Daten</p>
  <?php endif; ?>

  <details><summary>Bisherige Seitenaufrufe</summary>
    <p><?= cs_escape(cs_value($pageViews)) ?> Seitenaufrufe im gewählten Zeitraum.</p>
    <p class="note">Die bisherigen Daten bleiben erhalten. Seitenaufrufe lassen sich nicht nachträglich in Tagesbesucher umrechnen.</p>
  </details>
  </details>
<details class="report" id="google"><summary>Google-Suche</summary>
  <?php require __DIR__ . '/google.php'; ?>
</details>
<details class="report" id="measurement"><summary>Datenstand und Erklärungen</summary>
  <details>
    <summary>Häufige Seiten</summary>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Häufige Seiten im Zeitraum">
      <table>
        <thead><tr><th scope="col">Seite</th><th scope="col">Seitenaufrufe</th></tr></thead>
        <tbody>
          <?php
          $routes = [];
          foreach ($days as $day) {
              foreach ($stats['days'][$day]['pageviews'] ?? [] as $path => $row) {
                  $routes[$path] = ($routes[$path] ?? 0) + (cs_count($row['views'] ?? null) ?? 0);
              }
          }
          arsort($routes);
          ?>
          <?php if ($routes === []): ?><tr><td colspan="2" class="empty">Keine Aufrufdaten</td></tr><?php endif; ?>
          <?php foreach ($routes as $path => $count): ?><tr><th scope="row"><?= cs_escape($path) ?></th><td><?= cs_number($count) ?></td></tr><?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </details>
  <details>
    <summary>Versand und Erstattungen</summary>
    <dl class="number-list">
      <?php foreach (['grossGoodsMinor' => 'Warenwert vor Erstattungen', 'refundGoodsMinor' => 'Erstatteter Warenwert', 'shippingMinor' => 'Versandkosten', 'refundShippingMinor' => 'Erstatteter Versand', 'unresolvedRefunds' => 'Ungeklärte Erstattungen'] as $field => $label): ?>
      <div><dt><?= $label ?></dt><dd><?= cs_escape(cs_value(cs_business($business, $days, $field), $field !== 'unresolvedRefunds')) ?></dd></div>
      <?php endforeach; ?>
    </dl>
  </details>
  <details>
    <summary>Wie werden die Zahlen ermittelt?</summary>
    <p>Die Shopdaten stammen aus bestätigten Bestellungen und verifizierten Zahlungen. Die Dankeseite allein zählt nicht.
      Erstattungen mindern den Warenwert am ursprünglichen Verkaufstag. Unklare Teilbeträge lassen den Umsatz offen.
      Stornierungen allein ändern den Zahlungsbetrag nicht. Gespeicherte Endpreise ohne zusätzliche Steuerberechnung.</p>
    <p>Die Kaufquote würde den Anteil gemessener Besuche mit mindestens einem bestätigten Kauf zeigen.
      Der Tageszähler speichert keine Wege, Gerätegruppen oder Kaufverknüpfungen. Herkunft bezeichnet Einstiegsaufrufe.
      Bestätigte eigene Prüfkäufe und interne Verwaltungsseiten sind ausgenommen. Nicht alle eigenen Aufrufe und Bots sind erkennbar.
      Die neue Filterung gilt erst ab Veröffentlichung. Vorherige Zähler bleiben unverändert.</p>
    <dl class="number-list">
      <div><dt>Website · Stand</dt><dd><?= cs_escape(cs_time($websiteDate)) ?></dd></div>
      <div><dt>Tagesbesucher · Stand</dt><dd><?= $visitorStatus === 'error' ? 'Abruf fehlgeschlagen' : cs_escape(cs_time($visitorDate ? date(DATE_ATOM, $visitorDate) : null)) ?></dd></div>
      <div><dt>Bestelldaten ab</dt><dd><?= isset($business['data']['dataSince']) ? cs_escape($business['data']['dataSince']) : 'Nicht erfasst' ?></dd></div>
      <div><dt>Bestellungen · Stand</dt><dd><?= cs_escape(cs_time($businessDate)) ?></dd></div>
      <?php if ($excluded > 0): ?><div><dt>Ausgeschlossene Testkäufe · insgesamt</dt><dd><?= $excluded ?></dd></div><?php endif; ?>
      <div><dt>Vorperiode</dt><dd><?= cs_escape($previousRange) ?></dd></div>
      <div><dt>Besuchertage · Vorperiode</dt><dd><?= cs_escape(cs_value($previousViews)) ?></dd></div>
      <div><dt>Bestellungen · Vorperiode</dt><dd><?= cs_escape(cs_value(cs_business($business, $previousDays, 'orders'))) ?></dd></div>
      <div><dt>Warenumsatz · Vorperiode</dt><dd><?= cs_escape(cs_value(cs_business($business, $previousDays, 'netGoodsMinor'), true)) ?></dd></div>
    </dl>
  </details>
</details>
</div>
</main>
</body></html>
