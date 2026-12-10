<?php
declare(strict_types=1);

require __DIR__ . '/../../product-offer-hosting/_internal/product-offers.php';
require __DIR__ . '/../../merchant-feed-hosting/_internal/merchant-feed.php';

use function Carmaja\MerchantFeed\respond;
use function Carmaja\MerchantFeed\fetchOffers;

function expectFeed(bool $condition, string $message): void
{
    if (!$condition) throw new RuntimeException($message);
}

$root = sys_get_temp_dir() . '/carmaja-merchant-feed-' . bin2hex(random_bytes(8));
$catalogFile = $root . '/merchant-catalog.json';
$first = '11111111-1111-4111-8111-111111111111';
$second = '22222222-2222-4222-8222-222222222222';
$items = [
    ['sku' => 'CP-2026-0010', 'productId' => $first, 'slug' => 'cp-2026-0010-amazonit-armband',
        'title' => 'Stein & "Glanz" <Armband>', 'description' => 'Größe 18,5 cm',
        'image' => '/images/products/CP-2026-0010/01.jpg'],
    ['sku' => 'CP-2026-0025', 'productId' => $second, 'slug' => 'cp-2026-0025-amazonit-set',
        'title' => 'Amazonit Set', 'structuredTitle' => 'Amazonit-Armband-Set für Erwachsene & Kinder',
        'description' => 'Erwachsene: ca. 18,5 cm · Kinder: ca. 14,5 cm',
        'image' => '/images/products/CP-2026-0025/02.jpg'],
];

$offer = static fn(string $id, int $cents, bool $available): object => (object) [
    'productId' => $id, 'priceMinor' => $cents, 'currency' => 'eur',
    'available' => $available, 'availableQuantity' => $available ? 1 : 0,
];
$nextPrice = 2450;
$failure = null;
$calls = 0;
$loadOffers = static function (array $ids, int $deadline) use ($first, $second, $offer, &$calls, &$nextPrice, &$failure): array {
    ++$calls;
    expectFeed($ids === [$first, $second], 'Only the two published sale IDs may be requested.');
    expectFeed($deadline > hrtime(true), 'Offer retrieval must have a deadline.');
    if ($failure === 'timeout') throw new RuntimeException('Simulated upstream timeout');
    $offers = [$first => $offer($first, $nextPrice, true), $second => $offer($second, 3205, false)];
    if ($failure === 'missing') unset($offers[$second]);
    if ($failure === 'identity') $offers[$second] = $offer($first, 3205, false);
    if ($failure === 'currency') $offers[$second]->currency = 'usd';
    return $offers;
};

try {
    mkdir($root . '/armbaender', 0700, true);
    mkdir($root . '/images/products', 0700, true);
    foreach ($items as $item) {
        mkdir($root . '/armbaender/' . $item['slug']);
        file_put_contents($root . '/armbaender/' . $item['slug'] . '/index.html', 'Local product');
        mkdir(dirname($root . $item['image']));
        file_put_contents($root . $item['image'], 'Local main image');
    }
    $writeCatalog = static fn(array $products) => file_put_contents($catalogFile,
        json_encode(['version' => 1, 'products' => $products], JSON_THROW_ON_ERROR));
    $writeCatalog($items);

    $reply = respond($root, '/merchant-feed.xml', 'GET', $loadOffers);
    expectFeed($reply['status'] === 200, 'Valid feed must respond 200.');
    expectFeed($reply['headers']['Content-Type'] === 'application/rss+xml; charset=utf-8'
        && $reply['headers']['Cache-Control'] === 'no-store' && $reply['headers']['X-Robots-Tag'] === 'noindex', 'RSS headers.');
    $document = new DOMDocument();
    expectFeed($document->loadXML($reply['body'], LIBXML_NONET), 'The response must be valid XML.');
    $xpath = new DOMXPath($document);
    $xpath->registerNamespace('g', 'http://base.google.com/ns/1.0');
    expectFeed($xpath->evaluate('count(/rss/channel/item)') === 2.0, 'Exactly two feed entries.');
    expectFeed($xpath->evaluate('string(//item[1]/g:title)') === $items[0]['title'], 'XML special characters restored.');
    expectFeed($xpath->evaluate('count(//item[1]/g:structured_title | //item[2]/g:title)') === 0.0, 'One title type per item.');
    expectFeed($xpath->evaluate('string(//item[2]/g:structured_title/g:content)') === $items[1]['structuredTitle']
        && $xpath->evaluate('string(//item[2]/g:structured_title/g:digital_source_type)') === 'trained_algorithmic_media',
        'Structured title content and provenance.');
    expectFeed($xpath->evaluate('string(//item[2]/g:description)') === $items[1]['description'], 'Both set sizes present.');
    expectFeed($xpath->evaluate('string(//item[1]/g:price)') === '24.50 EUR'
        && $xpath->evaluate('string(//item[2]/g:price)') === '32.05 EUR', 'Both prices from API.');
    expectFeed($xpath->evaluate('string(//item[1]/g:availability)') === 'in_stock'
        && $xpath->evaluate('string(//item[2]/g:availability)') === 'out_of_stock', 'Out-of-stock item stays listed.');
    expectFeed($xpath->evaluate('string(//item[2]/g:condition)') === 'new'
        && $xpath->evaluate('count(//*[contains(local-name(), "return")])') === 0.0, 'New condition and no return field.');

    $nextPrice = 3005;
    expectFeed(str_contains(respond($root, '/merchant-feed.xml?price=1', 'GET', $loadOffers)['body'], '30.05 EUR')
        && $calls === 2, 'A fresh API price wins over query parameters and prior calls.');
    $head = respond($root, '/merchant-feed.xml', 'HEAD', $loadOffers);
    expectFeed($head['status'] === 200 && $head['body'] === '', 'HEAD has status and no body.');
    expectFeed(respond($root, '/merchant-feed.php', 'GET', $loadOffers)['status'] === 404, 'Direct entry is unavailable.');
    expectFeed(respond($root, '/merchant-catalog.json', 'GET', $loadOffers)['status'] === 404, 'Catalog is not an entry point.');
    expectFeed(respond($root, '/merchant-feed.xml', 'POST', $loadOffers)['status'] === 405 && $calls === 3, 'Wrong methods do not query the API.');

    foreach (['timeout', 'missing', 'identity', 'currency'] as $failure) {
        $error = respond($root, '/merchant-feed.xml', 'GET', $loadOffers);
        expectFeed($error['status'] === 503 && $error['headers']['Retry-After'] === '60'
            && !str_contains($error['body'], '<item>') && !str_contains($error['body'], '30.05 EUR'), 'No partial or old XML.');
    }
    $callsBefore = $calls;
    foreach ([[], [$items[0], $items[0]], [array_replace($items[0], ['image' => 'https://example.com/1.jpg'])],
        [array_replace($items[0], ['sku' => 'CP-2026-0023'])],
        [array_replace($items[0], ['structuredTitle' => ' '])]] as $badCatalog) {
        $writeCatalog($badCatalog);
        expectFeed(respond($root, '/merchant-feed.xml', 'GET', $loadOffers)['status'] === 503, 'Invalid catalog fails closed.');
    }
    unlink($catalogFile);
    expectFeed(respond($root, '/merchant-feed.xml', 'GET', $loadOffers)['status'] === 503
        && $calls === $callsBefore, 'Absent and invalid catalogs send no API request.');
    $ids = array_map(static fn(int $n) => sprintf('11111111-2222-3333-4444-%012d', $n), range(1, 25));
    $batches = [];
    $request = static function (array $ids, int $timeout) use ($offer, &$batches): array {
        expectFeed($timeout > 0 && $timeout <= 5000, 'Bounded request deadline');
        $batches[] = $ids;
        $products = array_map(static fn($id) => $offer($id, 3005, false), array_reverse($ids));
        return ['result' => CURLE_OK, 'status' => 200, 'body' => json_encode(['products' => $products], JSON_THROW_ON_ERROR)];
    };
    $deadline = hrtime(true) + 22000000000;
    $current = array_slice($ids, 0, 24);
    for ($n = 0; $n < 3; ++$n) {
        $live = fetchOffers($current, $deadline, $request);
        expectFeed(count($live) === 24 && $live[$ids[0]]->productId === $ids[0], 'Response order independent');
    }
    expectFeed($batches === [$current, $current, $current], 'Three fresh feed reads use three API requests');
    $batches = [];
    fetchOffers($ids, $deadline, $request);
    expectFeed(array_map('count', $batches) === [24, 1], 'Larger catalogs use bounded batches');

    foreach (['rate', 'temporary', 'missing', 'duplicate', 'unknown', 'currency'] as $case) {
        $attempts = 0;
        $transport = static function ($batch, $timeout) use ($case, &$attempts, $offer, $first, $second): array {
            ++$attempts;
            $products = [$offer($first, 2450, true), $offer($second, 3205, false)];
            if ($case === 'missing') array_pop($products);
            if ($case === 'duplicate') $products[1] = $products[0];
            if ($case === 'unknown') $products[1]->productId = '33333333-3333-4333-8333-333333333333';
            if ($case === 'currency') $products[1]->currency = 'usd';
            $status = match ($case) { 'rate' => 429, 'temporary' => 503, default => 200 };
            return ['result' => CURLE_OK, 'status' => $status, 'body' => json_encode(['products' => $products], JSON_THROW_ON_ERROR)];
        };
        $writeCatalog($items);
        $failed = respond($root, '/merchant-feed.xml', 'GET', static fn($batch, $limit) => fetchOffers($batch, $limit, $transport));
        expectFeed($failed['status'] === 503 && !str_contains($failed['body'], '<item>'), 'Incomplete or unavailable batch: ' . $case);
        expectFeed($attempts === ($case === 'temporary' ? 2 : 1), 'No retry on invalid data or HTTP 429');
    }
    echo "MERCHANT_FEED_PHP_OK\n";
} finally {
    if (is_file($catalogFile)) unlink($catalogFile);
    foreach ($items as $item) {
        $page = $root . '/armbaender/' . $item['slug'];
        if (is_file($page . '/index.html')) unlink($page . '/index.html');
        if (is_dir($page)) rmdir($page);
        if (is_file($root . $item['image'])) unlink($root . $item['image']);
        if (is_dir(dirname($root . $item['image']))) rmdir(dirname($root . $item['image']));
    }
    foreach (['/images/products', '/images', '/armbaender', ''] as $directory) {
        if (is_dir($root . $directory)) rmdir($root . $directory);
    }
}
