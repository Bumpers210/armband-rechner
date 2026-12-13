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
$marketing = cs_snapshot('CARMAJA_STATS_MARKETING_FILE', 'marketing', $allowTest);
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
$window = in_array($_GET['postWindow'] ?? '', ['first14', 'lifetime', 'period'], true) ? $_GET['postWindow'] : 'period';
$windowLabel = ['first14' => 'Erste 14 Tage', 'lifetime' => 'Gesamtstand', 'period' => 'Gewählter Zeitraum'][$window];
$posts = cs_posts($marketing, $period, $window);
$catalogStatus = 'ok';
try { $catalog = cs_catalog($business); }
catch (Throwable) { $catalog = []; $catalogStatus = 'error'; }
$productQuery = is_string($_GET['product'] ?? null) ? mb_substr($_GET['product'], 0, 120) : '';
$availabilityFilter = in_array($_GET['availability'] ?? '', ['available', 'unavailable', 'disabled', 'unpublished', 'unknown'], true) ? $_GET['availability'] : '';
$sort = in_array($_GET['sort'] ?? '', ['name', 'views', 'units', 'revenue', 'starts', 'postCount'], true) ? $_GET['sort'] : 'views';
$bySku = [];
foreach ($catalog as $id => $product) {
    if (!empty($product['sku'])) { $bySku[$product['sku']][] = $id; }
}
foreach ($posts as &$post) {
    $ids = $bySku[$post['sku'] ?? ''] ?? [];
    if (!isset($post['productId']) && count($ids) === 1) { $post['productId'] = $ids[0]; }
}
unset($post);
$productRows = [];
foreach ($catalog as $id => $product) {
    $product['id'] = $id;
    $product['views'] = cs_product_views($productStats, $productDays, $product);
    $product['starts'] = cs_business($business, $days, 'starts', $id);
    $product['units'] = cs_business($business, $days, 'units', $id);
    $product['revenue'] = cs_business($business, $days, 'netGoodsMinor', $id);
    $product['posts'] = array_values(array_filter($posts, static fn ($post) => ($post['productId'] ?? null) === $id));
    $product['postCount'] = ['value' => $product['posts'] ? count($product['posts']) : null];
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
$social = cs_snapshot('CARMAJA_STATS_SOCIAL_FILE', 'social-daily', $allowTest);
$channels = $social['data']['channels'] ?? [];
$daily = [];
foreach ($days as $day) {
    $daily[] = [
        'day' => $day,
        'instagram' => $channels['instagram']['days'][$day][0] ?? null,
        'followers' => $channels['instagram']['days'][$day][1] ?? null,
        'pinterest' => $channels['pinterest']['days'][$day][0] ?? null,
        'outbound' => $channels['pinterest']['days'][$day][1] ?? null,
        'products' => cs_all_product_views($stats, [$day])['value'],
        'views' => cdv_metric($visitorData, [$day])['value'],
        'orders' => cs_business($business, [$day], 'orders')['value'],
    ];
}
$sources = ['google' => 'Google-Suche', 'pinterest' => 'Pinterest', 'instagram' => 'Instagram', 'other-social' => 'Weitere soziale Netzwerke',
    'other-search' => 'Andere Suchmaschinen', 'other-website' => 'Andere verweisende Websites', 'direct-unknown' => 'Ohne erkennbare Herkunft'];
$availabilityLabels = ['available' => 'Kaufbar', 'unavailable' => 'Aktuell nicht verfügbar', 'disabled' => 'Verkauf deaktiviert', 'unpublished' => 'Nicht veröffentlicht'];
$timelineChart = array_slice($daily, -90);
$pinStart = null;
foreach (array_keys($stats['days'] ?? []) as $day) {
    if (cs_entries($stats, [$day], 'pinterest', $day) > 0 && ($pinStart === null || $day < $pinStart)) { $pinStart = $day; }
}
$visitorDays = array_keys($visitorData['days']);
$visitorDate = isset($visitorPath) && is_file($visitorPath) ? @filemtime($visitorPath) : false;
$missing = ['value' => null, 'status' => 'missing'];
$confirmedStarts = cs_business($business, $days, 'confirmedStarts');
$insights = cs_insights($business, $days, $marketing['status'] === 'ok' ? $posts : []);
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
        ...array_filter(array_intersect_key($_GET, array_flip(['product', 'availability', 'sort', 'postWindow'])), 'is_string'),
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
.thumb { width: 64px; height: 64px; object-fit: cover; }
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
.glance, .channel, .notice { margin-top: 1rem; border-radius: .85rem; padding: 1.1rem 1.35rem; }
.glance { background: var(--green); color: white; }
.glance small { color: #e4ecdf; margin-top: .75rem; }
.facts, .figures { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .75rem; margin: 0; }
.facts div, .figures div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }
.facts dd, .figures dd { margin: 0; font-size: 1.65rem; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
.facts dt, .figures dt { font-size: .9rem; margin-top: .2rem; }
.channels { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1rem; }
.channel { background: var(--paper); border: 1px solid var(--line); padding-bottom: .35rem; }
.channel h2, .notice h2 { font-size: 1.45rem; margin-bottom: .2rem; }
.figures { margin-top: 1rem; }
.figures dd { color: var(--green); }
.figures dt { color: var(--quiet); font-size: .86rem; }
.channel summary { font-size: .88rem; font-weight: 600; }
.channel details[open] { padding-bottom: .6rem; }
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
  .channels { grid-template-columns: 1fr; gap: 0; }
  .glance, .channel, .notice { padding: .95rem; }
  .channel { padding-bottom: .2rem; }
  .facts { grid-template-columns: 1fr; gap: .45rem; }
  .facts div { flex-direction: row; align-items: center; justify-content: space-between; gap: .5rem; }
  .facts dt { margin: 0; }
  .facts dd { font-size: 1.1rem; text-align: right; }
  .figures { margin-top: .75rem; gap: .45rem; }
  .figures dt { overflow-wrap: anywhere; hyphens: auto; }
  .figures dd { font-size: 1.35rem; }
  .channel details { margin-top: .2rem; }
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
      <?php cs_preserve(['productViews', 'product', 'availability', 'sort', 'postWindow']); ?>
      <input type="hidden" name="period" value="custom">
      <label>Von<input type="date" name="from" value="<?= $period['start']->format('Y-m-d') ?>" max="<?= $today ?>" required></label>
      <label>Bis<input type="date" name="to" value="<?= $period['end']->modify('-1 day')->format('Y-m-d') ?>" max="<?= $today ?>" required></label>
      <button>Anzeigen</button>
    </form>
  </details>
</header>
<?php
$instagram = cs_snapshot('CARMAJA_STATS_INSTAGRAM_FILE', 'instagram', $allowTest);
$account = cs_instagram_window($instagram, $period['preset']);
[$pins, $pinArchive] = cs_pin_overview($marketing, $period, $window, $posts);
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
  foreach (['products'=>'Aufrufe', 'views'=>'Besucher', 'orders'=>'Bestellungen', 'instagram'=>'Instagram', 'pinterest'=>'Pinterest'] as $field => $title):
      $chart = cs_daily_chart(array_column($timelineChart, $field));
  ?>
  <input class="sr-only" type="radio" name="trend" id="trend-<?= $field ?>" <?= $field === 'products' ? 'checked' : '' ?>>
  <label for="trend-<?= $field ?>"><?= $title ?></label>
  <figure>
    <figcaption>
      <?= ['products'=>'Aufrufe der Armbandseiten', 'views'=>'Besucher pro Tag', 'orders'=>'Bezahlte Bestellungen',
          'instagram'=>'Instagram-Aufrufe · Buffer', 'pinterest'=>'Pinterest-Einblendungen · Metricool'][$field] ?>
      <?php if (isset($channels[$field])): ?>
        · Stand <?= cs_escape(cs_time($channels[$field]['readAt'])) ?>
        <?= new DateTimeImmutable($channels[$field]['readAt']) < new DateTimeImmutable('-36 hours') ? ' · Aktualisierung ausstehend' : '' ?>
      <?php elseif (in_array($field, ['instagram','pinterest'], true) && $social['status'] === 'error'): ?>
        · Abruf fehlgeschlagen
      <?php endif; ?>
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
        <thead><tr><th scope="col">Tag</th><th scope="col">Armbandaufrufe</th><th scope="col">Tagesbesucher</th><th scope="col">Bestellungen</th><th scope="col">Instagram-Aufrufe</th><th scope="col">Instagram-Follower</th><th scope="col">Pinterest-Einblendungen</th><th scope="col">Ausgehende Pinterest-Klicks</th><th scope="col">Belegte Beiträge</th></tr></thead>
        <tbody>
          <?php foreach ($daily as $row): ?>
          <tr>
            <th scope="row"><time datetime="<?= cs_escape($row['day']) ?>"><?= cs_date($row['day'])->format('d.m.Y') ?></time><?= $row['day'] === $today ? ' · Heute' : '' ?></th>
            <?php foreach (['products', 'views', 'orders', 'instagram', 'followers', 'pinterest', 'outbound'] as $field): ?><td><?= $row[$field] === null ? 'Keine Daten' : cs_number($row[$field]) ?></td><?php endforeach; ?>
            <td><?php
              $published = array_filter($posts, static fn ($post) => (new DateTimeImmutable($post['publishedAt']))->setTimezone($period['start']->getTimezone())->format('Y-m-d') === $row['day']);
              echo $published ? cs_number(count($published)) : cs_missing_cell();
            ?></td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </details>
</section>

<div class="channels">
  <section class="channel" aria-labelledby="ig-title">
    <h2 id="ig-title">Instagram</h2>
    <?php if ($account): ?>
      <small>Kontobericht · Letzte <?= $account['length'] ?> Tage · Stand <?= cs_escape(cs_time($instagram['data']['generatedAt'])) ?></small>
      <?php if ($instagram['status'] !== 'ok'): ?><small><?= CS_LABELS[$instagram['status']] ?></small><?php endif; ?>
      <dl class="figures">
        <?php foreach (['viewers'=>'Betrachter', 'profileViews'=>'Profilaufrufe', 'externalTaps'=>'Tipps auf den Link'] as $name=>$label): ?>
          <div><dt><?= $label ?></dt><dd><?= cs_number($account['metrics'][$name] ?? null) ?></dd></div>
        <?php endforeach; ?>
      </dl>
      <details><summary>Mehr zu Instagram</summary>
        <p><?= cs_number($account['metrics']['views'] ?? null) ?> Aufrufe · <?= cs_number($account['metrics']['interactions'] ?? null) ?> Reaktionen und andere Interaktionen</p>
        <small>Aus den <a href="https://www.instagram.com/accounts/insights/?timeframe=<?= $account['length'] ?>" rel="noreferrer noopener">Konto-Statistiken von Carmaja</a>. Die Werte können Werbung enthalten.
        Ein Tipp auf einen externen Link zeigt nicht, ob jemand im Shop angekommen ist.</small>
      </details>
    <?php else: ?>
      <p><?= $instagram['data'] ? 'Für diese Auswahl liegt kein passender Instagram-Zeitraum vor.' : CS_LABELS[$instagram['status']] ?></p>
    <?php endif; ?>
  </section>
  <section class="channel" aria-labelledby="pin-title">
    <h2 id="pin-title">Pinterest</h2>
    <?php if ($pins): ?>
      <small>Bericht zu <?= count($pins) ?> <?= count($pins) === 1 ? 'Pin' : 'Pins' ?> · <?= $pinArchive ? 'Letzter Bericht vom ' . cs_escape($pinArchive) : ($window === 'period' ? cs_escape($range) : $windowLabel) ?></small>
      <?php if ($marketing['status'] !== 'ok'): ?><small><?= CS_LABELS[$marketing['status']] ?></small><?php endif; ?>
      <dl class="figures">
        <?php foreach (['impressions'=>'Einblendungen', 'pinClicks'=>'Pin-Öffnungen', 'outboundClicks'=>'Klicks auf den Link'] as $name=>$label): ?>
          <div><dt><?= $label ?></dt><dd><?= cs_number(cs_post_total($pins, $name)) ?></dd></div>
        <?php endforeach; ?>
      </dl>
      <details><summary>Welche Pins brachten Klicks?</summary>
        <?php foreach ($pins as $pin): ?>
        <?php if (cs_count($pin['metrics']['outboundClicks'] ?? null) > 0): ?>
          <p><b><?= cs_number($pin['metrics']['outboundClicks']) ?> ×</b> <a href="<?= cs_escape($pin['url']) ?>" rel="noreferrer noopener"><?= cs_escape($pin['title'] ?? $pin['id']) ?></a></p>
        <?php endif; ?>
        <?php endforeach; ?>
        <?php if (cs_post_total($pins, 'outboundClicks') === null): ?><p>Für dieses Zeitfenster fehlen Klickzahlen.</p>
        <?php elseif (cs_post_total($pins, 'outboundClicks') === 0): ?><p>Kein ausgehender Klick.</p><?php endif; ?>
        <small>Stand <?= cs_escape(cs_time($marketing['data']['generatedAt'] ?? null)) ?></small>
      </details>
    <?php else: ?>
      <p><?= $marketing['data'] ? 'Für diese Auswahl liegen keine Pins vor.' : CS_LABELS[$marketing['status']] ?></p>
    <?php endif; ?>
  </section>
</div>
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
        ['Armband in den Warenkorb gelegt', $missing],
        ['Bestellvorgang begonnen · Zahlungsseite bereitgestellt', $checkouts],
        ['Zahlung bestätigt · Bestellungen nach Bestätigungstag', $orders],
    ] as [$label, $metric]): ?>
    <div><dt><?= $label ?></dt><dd><?= cs_escape(cs_value($metric)) ?></dd></div>
    <?php endforeach; ?>
  </dl>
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
      <tr><th scope="row"><?= cs_escape($label) ?></th><td><?= cs_number(cs_entries($stats, $days, $key, $pinStart)) ?></td>
        <td><?= cs_number(cs_entries($landingStats, $days, $key, $pinStart)) ?></td></tr>
    <?php endforeach; ?>
    </tbody></table>
  </div>
  <p class="note">Früher gehörte Pinterest zu „Weitere soziale Netzwerke“.
    <?= $pinStart === null ? 'Noch keine getrennten Pinterest-Einstiege belegt.' : 'Erster separater Beleg am ' . cs_date($pinStart)->format('d.m.Y') . '.' ?>
    Plattformklicks und Einstiege werden getrennt gezählt.</p>
  <?php if ($pinStart !== null && end($days) >= $pinStart): ?>
  <details><summary>Pinterest · organische Beiträge · Weihnachten 2026</summary>
    <p class="note">Teilmenge der Pinterest-Einstiege über gekennzeichnete Links. Die Kennzeichnung allein belegt keine Veröffentlichung.</p>
    <dl class="number-list"><?php for ($i = 2; $i <= 9; ++$i): ?>
    <div><dt>Beitrag P0<?= $i ?></dt><dd><?= cs_number(cs_entries($stats, $days, 'pinterest-p0' . $i, $pinStart)) ?></dd></div>
    <?php endfor; ?></dl>
  </details>
  <?php endif; ?>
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
          <?php $count = cs_entries($stats, [$row['day']], $key, $pinStart); ?>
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
  <p class="note">Filter gelten nur für diese Tabelle. Aufrufe können sich wiederholen. Besuche je Armband, Warenkorbaktionen und frühere Verfügbarkeit sind nicht erfasst.
    Wenige Aufrufe können auch wenig Werbung bedeuten.</p>
  <p class="note">Gezählt werden Zahlungsseiten mit belegter Warenkorbposition für dieses Armband. Verkauft zählt Stücke einschließlich späterer Erstattungen.
    Verfügbarkeit zum Bestell-Datenstand. Werbung nur für belegte Beiträge im Zeitraum · <?= $windowLabel ?>.
    Ein fehlender Beitragsbeleg heißt nicht, dass es keine Werbung gab. <a href="#posts">Vergleichsfenster ändern</a></p>
  <?php if ($productBaselineError): ?>
  <p class="notice" role="status">Ausgangsstand für Armband-Aufrufe konnte nicht geladen werden.</p>
  <?php elseif ($productBaseline !== null): ?>
  <?php
    $productQueryKeys = ['period', 'from', 'to', 'product', 'availability', 'sort', 'postWindow', 'scenario'];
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
      <?php cs_preserve(['period', 'from', 'to', 'postWindow', 'productViews']); ?>
      <label>Armband suchen<input name="product" value="<?= cs_escape($productQuery) ?>" placeholder="Name oder Artikelnummer"></label>
      <label>Verfügbarkeit<select name="availability">
        <?php foreach (['' => 'Alle', 'available' => 'Kaufbar', 'unavailable' => 'Nicht verfügbar', 'disabled' => 'Deaktiviert', 'unpublished' => 'Nicht veröffentlicht', 'unknown' => 'Unbekannt'] as $key => $label): ?>
        <option value="<?= $key ?>" <?= $availabilityFilter === $key ? 'selected' : '' ?>><?= $label ?></option>
        <?php endforeach; ?>
      </select></label>
      <label>Sortieren nach<select name="sort">
        <?php foreach (['views' => 'Aufrufen', 'name' => 'Name', 'starts' => 'Zahlungsseiten', 'postCount' => 'Beiträgen', 'units' => 'Verkauften Stücken', 'revenue' => 'Warenumsatz'] as $key => $label): ?>
        <option value="<?= $key ?>" <?= $sort === $key ? 'selected' : '' ?>><?= $label ?></option>
        <?php endforeach; ?>
      </select></label>
      <button>Anwenden</button>
    </form>
  </details>
  <div class="table-wrap catalog" tabindex="0" role="region" aria-label="Armbandauswertung, seitlich scrollbar">
    <table>
      <thead><tr><th scope="col">Armband</th><th scope="col">Aufrufe</th><th scope="col">Zahlungsseiten</th><th scope="col">Verkauft</th><th scope="col">Umsatz</th><th scope="col">Verfügbarkeit</th><th scope="col">Beiträge / zuletzt</th><th scope="col">Einblendungen</th><th scope="col">Ausgehende Klicks</th></tr></thead>
      <tbody>
        <?php if ($productRows === []): ?>
        <tr><td colspan="9" class="empty"><?= $catalogStatus === 'error' ? 'Katalog konnte nicht geladen werden.' : ($catalog === [] ? 'Es sind keine Armbanddaten verfügbar.' : 'Kein Armband passt zum Filter.') ?></td></tr>
        <?php endif; ?>
        <?php foreach ($productRows as $product): ?>
        <tr>
          <th scope="row"><?= cs_escape($product['name']) ?><small><?= cs_escape($product['sku'] ?? '') ?></small></th>
          <td><?= cs_escape(cs_display_value($product['views'])) ?></td>
          <td><?= cs_escape(cs_display_value($product['starts'])) ?><?= $product['starts']['value'] !== null && $product['starts']['status'] !== 'ok' ? '<small>Teilsumme</small>' : '' ?></td>
          <td><?= cs_escape(cs_display_value($product['units'])) ?></td>
          <td><?= cs_escape(cs_display_value($product['revenue'], true)) ?></td>
          <td><?= cs_escape($availabilityLabels[$product['availability'] ?? ''] ?? 'Nicht erfasst') ?></td>
          <td><?= cs_number($product['postCount']['value']) ?>
            <?php if ($product['posts']): ?><small><?= cs_escape(cs_time($product['posts'][0]['publishedAt'])) ?></small><?php endif; ?>
          </td>
          <td><?= cs_number(cs_post_total($product['posts'], 'impressions')) ?></td>
          <td><?= cs_number(cs_post_total($product['posts'], 'outboundClicks')) ?></td>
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
<details class="report" id="posts" <?= isset($_GET['postWindow']) ? 'open' : '' ?>><summary>Beiträge und Bildvarianten</summary>
    <?php if ($account): ?><p class="note">Die Instagram-Zahlen oben gelten für das ganze Konto. Einzelne Beiträge haben eigene Messwerte.</p><?php endif; ?>
    <p class="note">Veröffentlicht vom <?= cs_escape($range) ?> · Stand <?= cs_escape(cs_time($marketing['data']['generatedAt'] ?? null)) ?> · <?= CS_LABELS[$marketing['status']] ?>.
      Der Abruf bezieht sich auf die in dieser Zeit veröffentlichten Beiträge. Pin-Öffnungen sind keine ausgehenden Klicks. Eine Weiterleitung belegt keinen Shopbesuch oder Kauf.
      Nur gleiche Laufzeiten und dasselbe Armband vergleichen. Saison und Häufigkeit der Werbung können sich unterscheiden.</p>
    <form method="get" action="#posts">
      <?php cs_preserve(['period', 'from', 'to', 'product', 'availability', 'sort', 'productViews']); ?>
      <label>Vergleichsfenster<select name="postWindow">
        <option value="period" <?= $window === 'period' ? 'selected' : '' ?>>Gewählter Zeitraum</option>
        <option value="first14" <?= $window === 'first14' ? 'selected' : '' ?>>Erste 14 Tage</option>
        <option value="lifetime" <?= $window === 'lifetime' ? 'selected' : '' ?>>Gesamtstand</option>
      </select></label>
      <button>Anzeigen</button>
    </form>
    <dl class="number-list">
      <?php foreach (['pinterest' => 'Pinterest', 'instagram' => 'Einzelne Instagram-Beiträge'] as $platform => $label): ?>
      <?php $status = $marketing['status'] === 'error' ? 'error' : ($marketing['data']['platforms'][$platform]['status'] ?? 'disconnected'); ?>
      <div><dt><?= $label ?></dt><dd><?= CS_LABELS[$status] ?? CS_LABELS['partial'] ?>
        <?php if ($marketing['data'] !== null && $status !== 'disconnected'): ?> · <?= count(array_filter($posts, static fn ($post) => $post['platform'] === $platform)) ?> belegt<?php endif; ?></dd></div>
      <?php endforeach; ?>
    </dl>
    <?php $periodPins = array_filter($posts, static fn ($post) => $post['platform'] === 'pinterest'); ?>
    <?php if ($periodPins): ?>
    <div class="stats-extra">
      <?php foreach (['impressions'=>'Einblendungen', 'pinClicks'=>'Pin-Öffnungen', 'saves'=>'gespeichert', 'outboundClicks'=>'ausgehende Klicks'] as $field => $label): ?>
      <p><b><?= cs_number(cs_post_total($periodPins, $field)) ?></b><small>Pinterest · <?= $label ?></small></p>
      <?php endforeach; ?>
    </div>
    <?php endif; ?>
    <p class="note">Erste 14 Tage und Gesamtstand können über das gewählte Veröffentlichungsdatum hinausreichen. Ein Strich bedeutet fehlende Messwerte.</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Beitragsvergleich">
      <table>
        <thead>
          <tr><th scope="col">Beitrag</th><th scope="col">Armband / Bildvariante</th><th scope="col">Veröffentlicht</th><th scope="col">Einblendungen</th><th scope="col">Gespeichert</th><th scope="col">Pin geöffnet</th><th scope="col">Ausgehende Klicks</th><th scope="col">Shopbesuche / Käufe</th></tr>
        </thead>
        <tbody>
          <?php if ($posts === []): ?><tr><td colspan="8" class="empty">Keine Beitragsdaten</td></tr><?php endif; ?>
          <?php foreach ($posts as $post): ?>
          <tr>
            <th scope="row">
              <a href="<?= cs_escape($post['url']) ?>" rel="noreferrer noopener"><?= cs_escape(ucfirst($post['platform']) . ' · ' . $post['id']) ?></a>
              <?php if (is_string($post['title'] ?? null)): ?><small><?= cs_escape($post['title']) ?></small><?php endif; ?>
              <?php if (is_string($post['thumbnail'] ?? null) && preg_match('#^/images/products/[A-Z0-9-]+/\d{2}\.jpg$#D', $post['thumbnail'])): ?>
              <img class="thumb" loading="lazy" alt="Beitragsvorschau" src="<?= cs_escape($post['thumbnail']) ?>">
              <?php elseif (isset($catalog[$post['productId'] ?? '']) && preg_match('/^CP-\d{4}-\d{4}$/D', $sku = $catalog[$post['productId']]['sku'] ?? '') && is_file(carmaja_page_root() . '/images/products/' . $sku . '/01.jpg')): ?>
              <img class="thumb" loading="lazy" alt="" src="/images/products/<?= cs_escape($sku) ?>/01.jpg"><small>Katalogfoto</small>
              <?php endif; ?>
            </th>
            <td><?= cs_escape($catalog[$post['productId'] ?? '']['name'] ?? 'Nicht zugeordnet') ?><small><?= cs_escape($post['variant'] ?? 'Bildvariante nicht erfasst') ?></small></td>
            <td><?= cs_escape(cs_time($post['publishedAt'])) ?>
              <small>Stand <?= cs_escape(cs_time($post['readAt'])) ?></small>
              <?php if ($window === 'first14' && !$post['complete']): ?><small>Noch unvollständig · kein vollständiger 14-Tage-Beleg</small>
              <?php elseif (!$post['metrics']): ?><small>Keine Messwerte für dieses Fenster</small><?php endif; ?>
            </td>
            <?php foreach (['impressions', 'saves', 'pinClicks', 'outboundClicks'] as $field): ?>
            <?php $count = cs_count($post['metrics'][$field] ?? null); ?>
            <td><?= $count === null ? cs_missing_cell() : cs_number($count) ?></td>
            <?php endforeach; ?>
            <td>Nicht erfasst</td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <details>
      <summary>Veröffentlichungsstatus · letzter Arbeitsstand, unabhängig vom Zeitraum</summary>
      <dl class="number-list">
        <?php foreach (['planned' => 'Geplant', 'attempted' => 'Veröffentlichung versucht', 'failed' => 'Fehlgeschlagen'] as $state => $label): ?>
        <?php $count = cs_count($marketing['data']['workflowCounts'][$state] ?? null); ?>
        <div><dt><?= $label ?></dt><dd><?= $count === null ? cs_missing_cell() : cs_number($count) ?></dd></div>
        <?php endforeach; ?>
      </dl>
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
    <summary>Externe Linkklicks</summary>
    <?php
    $linkTotal = null;
    foreach ($days as $day) {
        if (isset($stats['days'][$day]['instagram'])) {
            $linkTotal = ($linkTotal ?? 0) + carmaja_bucket_total($stats['days'][$day], 'instagram');
        }
    }
    ?>
    <dl class="number-list"><div><dt>Instagram</dt><dd><?= $linkTotal === null ? cs_missing_cell() : cs_number($linkTotal) ?></dd></div></dl>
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
