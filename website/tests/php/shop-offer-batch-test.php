<?php
declare(strict_types=1);

require_once __DIR__ . '/../../test-api-private/program/cart-public.php';

function assertBatch(bool $valid, string $message): void
{
    if (!$valid) throw new RuntimeException($message);
}

// Temporary tables also allow this parity check to run against an isolated MySQL fixture.
function checkOfferBatch(PDO $db): void
{
    $db->exec('CREATE TEMPORARY TABLE commerce_products (product_id VARCHAR(36) PRIMARY KEY, name VARCHAR(40),
        price_minor INT, currency VARCHAR(3), product_version INT, sales_enabled INT, sales_model VARCHAR(30))');
    $db->exec('CREATE TEMPORARY TABLE commerce_inventory (product_id VARCHAR(36) PRIMARY KEY, on_hand INT UNSIGNED,
        quantity_confirmed INT, inventory_version INT)');
    $db->exec('CREATE TEMPORARY TABLE reservations (product_id VARCHAR(36), quantity INT UNSIGNED, blocks_stock INT, state VARCHAR(24))');
    $ids = array_map(static fn($n) => sprintf('11111111-2222-3333-4444-%012d', $n), range(1, 24));
    $shop = new CarmajaCartCommerce($db);
    $product = $db->prepare('INSERT INTO commerce_products VALUES (?, ?, ?, ?, 1, ?, ?)');
    $inventory = $db->prepare('INSERT INTO commerce_inventory VALUES (?, 12, ?, 1)');
    foreach ($ids as $i => $id) {
        $product->execute([$id, 'Set', 2500 + $i, 'eur', (int) ($i !== 3), $i === 4 ? 'unique' : 'stocked_collection']);
        if ($i !== 1) $inventory->execute([$id, (int) ($i !== 2)]);
    }
    $reserve = $db->prepare('INSERT INTO reservations VALUES (?, ?, ?, ?)');
    foreach (['creating', 'active', 'expired', 'manual_review'] as $state) $reserve->execute([$ids[0], 2, 1, $state]);
    $reserve->execute([$ids[0], 5, 0, 'active']);
    $reserve->execute([$ids[0], 5, 1, 'completed']);
    $reserve->execute([$ids[5], 15, 1, 'active']);

    $input = carmaja_cart_offer_ids(implode(',', $ids));
    $rows = $shop->loadOfferBatch(array_reverse($input), true);
    assertBatch(count($rows) === 24, 'All 24 offers returned');
    $batch = array_column($rows, null, 'productId');
    $publicFields = array_flip(['productId','priceMinor','currency','available','availableQuantity']);
    foreach ($ids as $id) {
        $single = array_intersect_key($shop->loadLiveProduct($id), $publicFields);
        assertBatch($batch[$id] === $single, 'Batch must match the individual public offer');
    }
    assertBatch($batch[$ids[0]]['availableQuantity'] === 4 && $batch[$ids[5]]['availableQuantity'] === 0, 'Reserved quantities');
    $closed = $shop->loadOfferBatch([$ids[0]], false)[0];
    assertBatch($closed['available'] === false && $closed['availableQuantity'] === 4, 'Checkout closure matches individual route');
    $db->prepare('UPDATE commerce_products SET price_minor = 3270 WHERE product_id = ?')->execute([$ids[0]]);
    $reserve->execute([$ids[0], 4, 1, 'active']);
    $fresh = $shop->loadOfferBatch([$ids[0]], true)[0];
    assertBatch($fresh['priceMinor'] === 3270 && !$fresh['available'] && !$fresh['availableQuantity'], 'Fresh offer after change');

    $wish = CARMAJA_INQUIRY_PRODUCTS['CP-2026-0023'];
    $product->execute([$wish, 'Inquiry', 4000, 'eur', 1, 'stocked_collection']);
    $inventory->execute([$wish, 1]);
    $legacy = new CarmajaCommercePdo($db);
    foreach ([4000, 8756] as $price) {
        $db->prepare('UPDATE commerce_products SET price_minor=?, product_version=product_version+1 WHERE product_id=?')
            ->execute([$price, $wish]);
        assertBatch($shop->inventory($wish)['available'] === 12, 'Confirmed positive inventory');
        foreach ([
            fn () => $shop->loadLiveProduct($wish),
            fn () => $shop->loadOfferBatch([$wish], false),
            fn () => $shop->loadOfferBatch([$ids[0], $wish], true),
            fn () => $legacy->loadLiveProduct($wish),
            fn () => $legacy->loadProductForCheckout(strtoupper($wish)),
            fn () => carmaja_commerce_validate_checkout([
                'checkoutId'=>'checkout-inquiry', 'idempotencyKey'=>'inquiry-key', 'requestHash'=>str_repeat('a',64),
                'productId'=>$wish, 'productVersion'=>2, 'sourceHash'=>str_repeat('b',64), 'priceMinor'=>$price,
                'currency'=>'eur', 'shippingSnapshot'=>['amountMinor'=>270], 'legalBundleId'=>'test-bundle', 'expiresAt'=>time()+600,
            ]),
        ] as $lookup) {
            try { $lookup(); throw new RuntimeException('Inquiry offer returned'); }
            catch (CarmajaCommerceException $error) {
                assertBatch($error->httpStatus === 404 && $error->errorCode === 'product_not_found', 'No public purchase offer');
            }
        }
    }

    foreach ([null, [], '', 'bad', implode(',', [...$ids,$ids[0]])] as $invalid) {
        try { carmaja_cart_offer_ids($invalid); throw new RuntimeException('Invalid query accepted'); }
        catch (CarmajaCommerceException $e) { assertBatch($e->httpStatus === 422, 'Invalid query'); }
    }
    foreach ([[$ids[0],$ids[0]], [], [...$ids,$ids[0]]] as $invalid) {
        try { $shop->loadOfferBatch($invalid, true); throw new RuntimeException('Invalid batch accepted'); }
        catch (CarmajaCommerceException $e) { assertBatch($e->httpStatus === 422, 'Invalid batch'); }
    }
    try { $shop->loadOfferBatch([$ids[0], '00000000-0000-0000-0000-000000000000'], true); throw new RuntimeException('Partial batch returned'); }
    catch (CarmajaCommerceException $e) { assertBatch($e->httpStatus === 404, 'Missing product'); }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    checkOfferBatch(new PDO('sqlite::memory:'));
    echo "SHOP_OFFER_BATCH_OK\n";
}
