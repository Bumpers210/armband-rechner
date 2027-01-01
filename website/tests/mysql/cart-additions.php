<?php
declare(strict_types=1);

// Called only inside the isolated package test, after migrations on its empty database.
function checkCartAdditionLifecycle(PDO $db): void
{
    $shop = new CarmajaCartCommerce($db);
    $owner = hash('sha256', 'fixture-cart-additions');
    $expires = gmdate('Y-m-d H:i:s', time() + 3600);
    $check = static function (bool $ok, string $reason): void {
        if (!$ok) { throw new RuntimeException($reason); }
    };
    $db->beginTransaction();
    try {
        $shop->upsertShopSession($owner, $owner, $expires, $owner, $expires, $expires);
        $id = 'cart-addition-test';
        $product = ['productId'=>$id,'productModelVersion'=>4,'productVersion'=>1,'sourceHash'=>hash('sha256',$id),
            'title'=>'Testarmband','description'=>'Lokale Testware','materials'=>['Test'],'metalElements'=>[],
            'braceletSizeCm'=>18,'pearlSizeMm'=>8,'images'=>[['src'=>'/images/products/test/01.jpg']],
            'priceMinor'=>2800,'currency'=>'eur','salesEnabled'=>true,'noticePolicyId'=>null,'notices'=>[]];
        $shop->projectCollectionProduct($product, 'publish', 'fixture-publish', hash('sha256',$id));
        $shop->adjustInventory(['productId'=>$id,'targetOnHand'=>10,'expectedInventoryVersion'=>0,
            'reason'=>'initial_count','correlationId'=>'fixture-stock','idempotencyKey'=>'fixture-stock'], 'fixture');
        $op = static fn(int $version, int $qty): array => ['expectedCartVersion' => $version, 'items' =>
            $qty ? [['productId'=>'cart-addition-test', 'quantity'=>$qty]] : []];
        $cart = $shop->replaceCart($owner, $op(0, 3), 'fixture-first');
        $check($cart['items'][0]['buyable'] && $cart['canCheckout'], 'Expected buyable test article');
        $shop->replaceCart($owner, $op(0, 3), 'fixture-first');
        foreach ([[$op(0, 2), 'fixture-first', 'idempotency_conflict'], [$op(0, 2), 'fixture-stale','cart_version_conflict'],
            [$op(1, 11), 'fixture-too-many','cart_quantity_limit']] as [$body, $key, $code]) {
            try { $shop->replaceCart($owner, $body, $key); throw new LogicException('Operation unexpectedly accepted'); }
            catch (CarmajaCommerceException $error) { $check($error->errorCode === $code, 'Unexpected rejection'); }
        }
        $shop->replaceCart($owner, $op(1, 4), 'fixture-increase');
        $shop->replaceCart($owner, $op(2, 4), 'fixture-no-change');
        $shop->replaceCart($owner, $op(3, 1), 'fixture-reduce');
        $shop->replaceCart($owner, $op(4, 0), 'fixture-clear');
        $check((int) $db->query("SELECT SUM(JSON_EXTRACT(result,'$.cartAddition')) FROM cart_operations")->fetchColumn() === 2, 'Expected exactly two committed increases');
        $check((int) $db->query('SELECT SUM(rejected) FROM cart_addition_hours')->fetchColumn() === 2,
            'Only key and version conflicts recorded, oversized request causes no write');
        $db->exec('SAVEPOINT multi_item');
        $secondId = 'cart-addition-second';
        $shop->projectCollectionProduct(array_replace($product, ['productId'=>$secondId, 'sourceHash'=>hash('sha256',$secondId)]),
            'publish', 'fixture-second', hash('sha256',$secondId));
        $multi = $op(5, 2);
        $multi['items'][] = ['productId'=>$secondId,'quantity'=>2];
        $shop->replaceCart($owner, $multi, 'fixture-multi');
        $multi['expectedCartVersion'] = 6;
        $multi['items'][0]['quantity'] = 1;
        $multi['items'][1]['quantity'] = 3;
        $shop->replaceCart($owner, $multi, 'fixture-mixed');
        $check((int) $db->query("SELECT SUM(JSON_EXTRACT(result,'$.cartAddition')) FROM cart_operations")->fetchColumn() === 4,
            'Two increases in one update count once, rising line with unchanged total counts once');
        $db->exec('ROLLBACK TO SAVEPOINT multi_item');
        $db->exec("UPDATE cart_operations SET created_at='2020-10-25 01:05:00'");
        $db->prepare("INSERT INTO cart_operations VALUES(?,?,?,'{}','2020-10-24 01:10:00')")->execute([$owner,'fixture-old',$owner]);
        $db->exec("UPDATE schema_migrations SET applied_at='2020-10-22 12:00:00' WHERE migration_id='commerce-v3-cart-additions'");
        $read = static function () use ($db): array {
            $report = ['days' => ['2020-10-24'=>[], '2020-10-25'=>[], '2020-10-26'=>[]]];
            carmaja_statistics_cart_additions($db, $report, new DateTimeImmutable('2020-10-27T00:00:00Z'));
            return $report;
        };
        $before = $read();
        $check($before['days']['2020-10-24']['cartAdditions'] === null && $before['days']['2020-10-25']['cartAdditions'] === 2
            && $before['days']['2020-10-26']['cartAdditions'] === 0, 'Unknown, confirmed additions and verified zero');
        $shop->cleanupExpiredCarts();
        $shop->cleanupExpiredCarts();
        $check((int) $db->query('SELECT SUM(additions) FROM cart_addition_hours')->fetchColumn() === 2
            && (int) $db->query('SELECT SUM(unclassified) FROM cart_addition_hours')->fetchColumn() === 1, 'Exactly-once hourly archival');
        $check((int) $db->query('SELECT COUNT(*) FROM cart_operations')->fetchColumn() === 0 && $read() === $before, 'Same dashboard after expiry');
    } finally { $db->rollBack(); }
    $check((int) $db->query('SELECT COUNT(*) FROM cart_addition_hours')->fetchColumn() === 0, 'Atomic rollback');
}
