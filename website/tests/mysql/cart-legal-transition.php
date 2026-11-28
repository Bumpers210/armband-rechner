<?php
declare(strict_types=1);

// Opt-in native integration test. Only a dedicated, empty loopback database is
// allowed; Stripe is an injected local double. Never load a runtime config.
ini_set('display_errors', '0');
ini_set('log_errors', '0');
date_default_timezone_set('UTC');
$checks = 0;
function transition_check(bool $ok, string $label): void {
    global $checks;
    if (!$ok) { throw new LogicException($label); }
    $checks++;
    echo "PASS $label\n";
}
function transition_reject(callable $call, string $code): void {
    try { $call(); } catch (CarmajaCommerceException $e) {
        transition_check($e->errorCode === $code, $code); return;
    }
    throw new LogicException('expected_' . $code);
}
function transition_register(PDO $pdo, array $bundle): void {
    transition_check($bundle['status'] === 'approved', 'only_approved_bundle_registered');
    $pdo->prepare('INSERT INTO legal_bundles (legal_bundle_id,terms_version,privacy_version,withdrawal_version,shipping_version,merchant_version,bundle_hash,status) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$bundle['id'], $bundle['version'], $bundle['version'], $bundle['version'], $bundle['version'], $bundle['version'], $bundle['contentHash'], 'approved']);
}
try {
    transition_check(PHP_SAPI === 'cli' && PHP_VERSION_ID >= 80400 && PHP_VERSION_ID < 80500, 'php84_cli');
    $private = json_decode((string) file_get_contents(sys_get_temp_dir() . '/carmaja-legal-v8-20261128/connection.json'), true, 16, JSON_THROW_ON_ERROR);
    transition_check($private['dsn'] === 'mysql:host=localhost;port=33128;dbname=cmj_legal_v8_fixture;charset=utf8mb4'
        && $private['user'] === 'cmj_legal_test', 'dedicated_loopback_target');
    $pdo = new PDO($private['dsn'], $private['user'], $private['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false, PDO::MYSQL_ATTR_SSL_CA => $private['caFile'], PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => true]);
    $pdo->exec("SET time_zone='+00:00'");
    transition_check($pdo->query('SELECT DATABASE()')->fetchColumn() === 'cmj_legal_v8_fixture'
        && str_starts_with((string) $pdo->query('SELECT VERSION()')->fetchColumn(), '8.0.'), 'native_mysql8');
    transition_check($pdo->query("SHOW SESSION STATUS LIKE 'Ssl_cipher'")->fetch(PDO::FETCH_NUM)[1] !== '', 'tls_with_certificate_verification');
    transition_check($pdo->query('SHOW TABLES')->fetchAll() === [], 'empty_fixture_required');
    $package = realpath($argv[1] ?? '') ?: throw new LogicException('package_required');
    $release = json_decode((string) file_get_contents($package . '/manifest.json'), true, 32, JSON_THROW_ON_ERROR);
    $bundle = json_decode((string) file_get_contents($package . '/private/legal/approved-cart.json'), true, 32, JSON_THROW_ON_ERROR);
    $old = json_decode((string) file_get_contents($argv[2] ?? ''), true, 32, JSON_THROW_ON_ERROR);
    transition_check($bundle['id'] === 'cmj-production-legal-2026-11-28-v8'
        && $bundle['contentHash'] === $release['legalBundleHash'], 'package_website_checkout_binding');
    transition_check($old['id'] === 'cmj-production-legal-2026-10-25-v7'
        && $old['contentHash'] === 'ed7713ce8d6c9f16b320f1376303df7f38c306177793a9c5beeb548b9455d752', 'historical_v7_fixture');
    require_once $package . '/private/program/cart-public.php';
    $commerce = new CarmajaCartCommerce($pdo);
    foreach ($release['migrations'] as $index => $migration) {
        $sql = $package . '/' . $migration['path'];
        if ($index === 0) { $commerce->migrate($sql); }
        else { $commerce->migrateForward($migration['migrationId'], $sql); }
    }
    transition_check(count($pdo->query('SHOW TABLES')->fetchAll()) > 30, 'real_commerce_schema_migrated');
    transition_register($pdo, $old);
    $oldRow = $pdo->query('SELECT * FROM legal_bundles')->fetch(PDO::FETCH_ASSOC);
    foreach (['local-set-0001' => 5650, 'local-single-0001' => 3050] as $id => $price) {
        $p = ['productId'=>$id,'productModelVersion'=>4,'productVersion'=>1,'sourceHash'=>hash('sha256',$id),
            'title'=>$id === 'local-set-0001' ? 'Künstliches Zweier-Set' : 'Künstliches Einzelarmband',
            'description'=>'Nur lokale Testdaten','priceMinor'=>$price,'currency'=>'eur','salesEnabled'=>true,
            'materials'=>[],'metalElements'=>[],'images'=>[]];
        $commerce->projectCollectionProduct($p, 'publish', 'projection-' . $id, hash('sha256', 'projection-' . $id));
        $commerce->adjustInventory(['productId'=>$id,'targetOnHand'=>100,'expectedInventoryVersion'=>0,
            'reason'=>'initial_count','correlationId'=>'initial-' . $id,'idempotencyKey'=>'initial-' . $id], 'local-fixture-operator');
    }
    $config = require dirname(__DIR__, 2) . '/config/runtime-config.production.example.php';
    $config['shopCheckoutEnabled'] = true; // This in-memory fixture only, never the source template.
    $config['stripeSecretKey'] = 'artificial-no-provider-key';
    $sessions = new class($pdo) {
        public array $created = [];
        public function __construct(private PDO $pdo) {}
        public function create(array $params, array $options): object {
            transition_check(!$this->pdo->inTransaction(), 'provider_called_after_commit');
            $id = 'cs_local_' . (count($this->created) + 1);
            $this->created[$id] = $params;
            return (object) ['id'=>$id,'url'=>'https://checkout.example.invalid/' . $id];
        }
        public function retrieve(string $id): object { return (object) ['id'=>$id,'status'=>'open','url'=>'https://checkout.example.invalid/' . $id]; }
    };
    $stripe = new CarmajaStripeGateway($config, (object) ['checkout'=>(object) ['sessions'=>$sessions]]);
    $cart = static function (string $label, array $items) use ($commerce): array {
        $owner = hash('sha256', 'fixture-owner-' . $label);
        $future = gmdate('Y-m-d H:i:s', time() + 3600);
        $commerce->upsertShopSession($owner, hash('sha256','csrf'), $future, hash('sha256','live'), $future, $future);
        $c = $commerce->replaceCart($owner, ['expectedCartVersion'=>0,'items'=>$items], 'put-' . $label);
        return [$owner, $c];
    };
    $start = static function (string $owner, array $quote, string $key) use ($commerce, $stripe, $config): array {
        return carmaja_cart_start($commerce, $stripe, $config, $owner,
            ['expectedCartVersion'=>$quote['cartVersion'],'checkoutContextToken'=>$quote['checkoutContextToken']], $key);
    };
    $shipping = carmaja_cart_shipping($config);
    [$ownerOld] = $cart('old-open', [['productId'=>'local-set-0001','quantity'=>1]]);
    $quoteOld = $commerce->quoteCart($ownerOld, $shipping, $old['id']);
    $checkoutOld = $start($ownerOld, $quoteOld, 'checkout-old-open');
    $oldCheckout = $pdo->query('SELECT * FROM checkout_sagas')->fetch(PDO::FETCH_ASSOC);
    transition_reject(fn () => $commerce->quoteCart($ownerOld, $shipping, $config['activeLegalBundleId']), 'legal_bundle_unavailable');
    transition_register($pdo, $bundle);
    transition_check($pdo->query("SELECT * FROM legal_bundles WHERE legal_bundle_id='" . $old['id'] . "'")->fetch(PDO::FETCH_ASSOC) === $oldRow, 'v7_registration_unchanged');
    transition_check($pdo->query('SELECT * FROM checkout_sagas')->fetch(PDO::FETCH_ASSOC) === $oldCheckout, 'existing_v7_checkout_unchanged');
    [$ownerTen] = $cart('ten-sets', [['productId'=>'local-set-0001','quantity'=>10]]);
    $quote = $commerce->quoteCart($ownerTen, $shipping, $config['activeLegalBundleId']);
    transition_check($quote['snapshot']['legalBundleId'] === $bundle['id'] && $quote['snapshot']['legalBundleHash'] === $bundle['contentHash'], 'new_quote_uses_approved_v8_hash');
    $checkout = $start($ownerTen, $quote, 'checkout-ten-sets');
    $params = $sessions->created[array_key_last($sessions->created)];
    transition_check($params['line_items'][0]['quantity'] === 10 && $quote['snapshot']['totalMinor'] === 56770, 'ten_sets_are_ten_articles_shipping_once');
    transition_check($params['metadata']['legalBundleId'] === $bundle['id'] && $params['payment_intent_data']['metadata'] === $params['metadata'], 'stripe_metadata_bound_to_v8');
    transition_check($params['consent_collection']['terms_of_service'] === 'required', 'terms_consent_still_required');
    $calls = count($sessions->created);
    transition_check($start($ownerTen, $quote, 'checkout-ten-sets')['reused'] && count($sessions->created) === $calls, 'idempotent_checkout_no_duplicate_provider_call');
    [$ownerMixed] = $cart('mixed', [['productId'=>'local-set-0001','quantity'=>6],['productId'=>'local-single-0001','quantity'=>4]]);
    $mixed = $commerce->quoteCart($ownerMixed, $shipping, $bundle['id']);
    transition_check(array_sum(array_column($mixed['snapshot']['items'],'quantity')) === 10 && $mixed['snapshot']['totalMinor'] === 46370, 'mixed_article_count_and_total');
    transition_reject(fn () => $commerce->replaceCart($ownerMixed, ['expectedCartVersion'=>1,'items'=>[['productId'=>'local-set-0001','quantity'=>11]]], 'put-eleven-sets'), 'cart_quantity_limit');
    transition_check($commerce->readCart($ownerMixed)['cartVersion'] === 1, 'rejected_eleventh_article_does_not_mutate_cart');
    $reservations = (int) $pdo->query('SELECT COUNT(*) FROM reservations')->fetchColumn();
    $pdo->prepare('UPDATE legal_bundles SET bundle_hash=? WHERE legal_bundle_id=?')->execute([str_repeat('f',64),$bundle['id']]);
    transition_reject(fn () => $start($ownerMixed, $mixed, 'checkout-stale-hash'), 'legal_snapshot_stale');
    transition_check((int) $pdo->query('SELECT COUNT(*) FROM reservations')->fetchColumn() === $reservations && count($sessions->created) === $calls, 'hash_mismatch_no_reservation_or_provider_call');
    $pdo->prepare('UPDATE legal_bundles SET bundle_hash=? WHERE legal_bundle_id=?')->execute([$bundle['contentHash'],$bundle['id']]);
    $pdo->prepare("UPDATE legal_bundles SET status='draft' WHERE legal_bundle_id=?")->execute([$bundle['id']]);
    transition_reject(fn () => $commerce->quoteCart($ownerMixed, $shipping, $bundle['id']), 'legal_bundle_unavailable');
    $pdo->prepare("UPDATE legal_bundles SET status='approved' WHERE legal_bundle_id=?")->execute([$bundle['id']]);
    $finalize = static function (array $checkout) use ($pdo,$commerce): array {
        $s = $pdo->prepare('SELECT c.*,p.amount_minor,p.stripe_checkout_session_id FROM checkout_sagas c JOIN payments p ON p.checkout_id=c.checkout_id WHERE c.checkout_id=?');
        $s->execute([$checkout['checkoutId']]); $c=$s->fetch(PDO::FETCH_ASSOC);
        return $commerce->finalizePayment($c['checkout_id'], ['paymentStatus'=>'succeeded','paymentIntentStatus'=>'succeeded',
            'paymentMethodType'=>'card','amountMinor'=>(int)$c['amount_minor'],'currency'=>'eur','legalBundleId'=>$c['legal_bundle_id'],
            'termsAccepted'=>true,'metadata'=>['checkoutId'=>$c['checkout_id'],'snapshotHash'=>$c['snapshot_hash']],
            'stripeCheckoutSessionId'=>$c['stripe_checkout_session_id'],'stripePaymentIntentId'=>'pi_local_' . $c['checkout_id'],
            'customerEmail'=>'fixture@example.invalid','customerName'=>'Künstliche Testperson',
            'shippingAddress'=>['line1'=>'Teststraße 1','city'=>'Berlin','postal_code'=>'10115','country'=>'DE']]);
    };
    $orderOld = $finalize($checkoutOld);
    transition_check($orderOld['status'] === 'confirmed', 'existing_v7_payment_finishes_after_v8_switch');
    $oldOrder = $pdo->query("SELECT * FROM orders WHERE legal_bundle_id='" . $old['id'] . "'")->fetch(PDO::FETCH_ASSOC);
    transition_check($orderOld === $finalize($checkoutOld), 'v7_payment_replay_keeps_existing_order');
    $order = $finalize($checkout);
    transition_check($order['status'] === 'confirmed', 'v8_checkout_completes_with_artificial_payment');
    $row = $pdo->query("SELECT * FROM orders WHERE legal_bundle_id='" . $bundle['id'] . "'")->fetch(PDO::FETCH_ASSOC);
    transition_check(json_decode($row['product_snapshot'],true)['legalBundleHash'] === $bundle['contentHash'], 'v8_order_preserves_legal_hash');
    transition_check($pdo->query("SELECT * FROM orders WHERE legal_bundle_id='" . $old['id'] . "'")->fetch(PDO::FETCH_ASSOC) === $oldOrder, 'v7_order_snapshot_not_rewritten');
    transition_check($commerce->inventory('local-set-0001')['onHand'] === 89, 'stock_deducted_per_article_not_physical_bracelet');
    echo "PASS native legal transition: $checks assertions; artificial data and injected Stripe only\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'FAIL local legal transition: ' . ($e instanceof LogicException ? $e->getMessage() : get_class($e)) . "\n");
    exit(1);
}
