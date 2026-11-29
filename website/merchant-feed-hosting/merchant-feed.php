<?php
declare(strict_types=1);

ini_set('display_errors', '0');
$method = (string) ($_SERVER['REQUEST_METHOD'] ?? '');
try {
    $library = __DIR__ . '/_internal/merchant-feed.php';
    if (!is_file($library)) throw new RuntimeException('Feed unavailable.');
    require_once $library;
    $reply = \Carmaja\MerchantFeed\respond(
        __DIR__,
        (string) ($_SERVER['REQUEST_URI'] ?? ''),
        $method,
        static function (array $ids, int $deadline): array {
            $offers = __DIR__ . '/_internal/product-offers.php';
            if (!is_file($offers)) throw new RuntimeException('Offer runtime unavailable.');
            require_once $offers;
            return \Carmaja\MerchantFeed\fetchOffers($ids, $deadline);
        },
    );
} catch (Throwable) {
    $reply = ['status' => 503, 'headers' => [
        'Content-Type' => 'text/plain; charset=utf-8', 'Cache-Control' => 'no-store',
        'X-Content-Type-Options' => 'nosniff', 'X-Robots-Tag' => 'noindex', 'Retry-After' => '60',
    ], 'body' => "Der Produktfeed ist vorübergehend nicht verfügbar.\n"];
}
http_response_code($reply['status']);
foreach ($reply['headers'] as $name => $value) header($name . ': ' . $value);
if ($method !== 'HEAD') echo $reply['body'];
