<?php
declare(strict_types=1);

// Install beside the private program/ directory, never in the HTTP document root.
if (PHP_SAPI !== 'cli' || $argc !== 2 ||
    !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $argv[1])) {
    exit(1);
}
ini_set('display_errors', '0');
ini_set('log_errors', '0');
ob_start();
try {
    define('CARMAJA_BOOTSTRAP_NO_RUN', true);
    require __DIR__ . '/program/bootstrap.php';
    require __DIR__ . '/program/commerce-bootstrap.php';
    require __DIR__ . '/program/shop-checkout.php';
    $config = carmaja_bootstrap_load_config();
    if (($config['environment'] ?? null) !== 'production'
        || ($config['shopWebsiteOrigin'] ?? null) !== 'https://www.carmaja-perlen.de'
        || ($config['inventoryCartEnabled'] ?? null) !== true
        || ($config['commerceRequireTls'] ?? null) !== true) {
        throw new RuntimeException();
    }

    // Same one-statement live projection as GET /shop/v3/product-offers.
    // No routing, browser session, rate bucket, checkout or provider calls.
    $commerce = carmaja_bootstrap_commerce($config);
    if (!$commerce instanceof CarmajaCartCommerce) throw new RuntimeException();
    $rows = $commerce->loadOfferBatch([$argv[1]], carmaja_shop_checkout_enabled($config));
    if (count($rows) !== 1 || ($rows[0]['productId'] ?? null) !== $argv[1]) throw new RuntimeException();
    $public = array_intersect_key($rows[0], array_flip([
        'productId', 'priceMinor', 'currency', 'available', 'availableQuantity',
    ]));
    $json = json_encode($public, JSON_THROW_ON_ERROR);
    if (ob_get_length() !== 0 || count($public) !== 5 || strlen($json) > 1024) throw new RuntimeException();
} catch (Throwable) {
    ob_end_clean();
    exit(1);
}
ob_end_clean();
echo $json;
