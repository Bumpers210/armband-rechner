<?php
declare(strict_types=1);

// Deploy only as control.php in a new private, synthetic test root. Never production.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors', '0'); ini_set('log_errors', '0'); umask(0077);
try {
    $root = __DIR__;
    if (!preg_match('#^/home/www/carmaja-private-test/daily-visitors-e2e-[0-9]{8}-[a-f0-9]{8}$#D', $root)
        || realpath($root) !== $root || is_link($root)) { throw new RuntimeException('Wrong test root'); }
    require $root . '/web/_internal/daily-visitors.php';
    $file = $root . '/data/daily-visitors.json';
    $action = $argv[1] ?? 'inspect';
    $write = function (string $path, string $bytes): void {
        if (file_exists($path) || is_link($path)) { throw new RuntimeException('Fixture exists'); }
        $f = fopen($path, 'x');
        if ($f === false) { throw new RuntimeException('Cannot create fixture'); }
        try { if (fwrite($f, $bytes) !== strlen($bytes)) { throw new RuntimeException('Fixture write incomplete'); } }
        finally { fclose($f); }
    };
    if ($action === 'init') {
        // URL is supplied once through stdin, never argv, output, log, or repository.
        $url = trim(stream_get_contents(STDIN));
        if (!preg_match('#^https://hc-ping\.com/[a-f0-9-]{36}$#D', $url)) { throw new RuntimeException('Invalid private monitor URL'); }
        foreach (['config', 'data', 'logs', 'restore'] as $dir) {
            if (file_exists($root . '/' . $dir) || !mkdir($root . '/' . $dir, 0700)) { throw new RuntimeException('Fixture directory exists'); }
        }
        $config = ['enabled' => false, 'privacyApproved' => false, 'consentVersion' => CDV_CONSENT,
            'origin' => 'https://example.invalid', 'dataFile' => $file];
        $write($root . '/config/daily-visitors.php', '<?php return ' . var_export($config, true) . ';');
        $write($root . '/config/operations.json', json_encode(['format' => 'daily-visitors-operations-v1',
            'environment' => 'isolated_test', 'webroot' => $root . '/web', 'pingUrl' => $url], JSON_THROW_ON_ERROR));
        $write($root . '/data/legacy-control.json', '{"artificial_legacy_count":123}');
        cdv_maintain($file);
        cdv_record($file, cdv_day(), str_repeat('1', 64));
        $write($root . '/data/expected-counts.json', json_encode(cdv_read($file)['days'], JSON_THROW_ON_ERROR));
        echo "Isolated fixture initialized; gates false; private mode 0600.\n";
    } elseif ($action === 'inspect') {
        $config = require $root . '/config/daily-visitors.php';
        $data = cdv_read($file);
        $runs = [];
        foreach (is_file($root . '/logs/runs.jsonl') ? file($root . '/logs/runs.jsonl', FILE_IGNORE_NEW_LINES) : [] as $line) {
            $entry = json_decode($line, true, 8, JSON_THROW_ON_ERROR);
            if (($entry['phase'] ?? null) === 'end') { $runs[] = $entry; }
        }
        echo json_encode(['gatesDisabled' => $config['enabled'] === false && $config['privacyApproved'] === false,
            'configMode0600' => (fileperms($root . '/config/operations.json') & 0777) === 0600,
            'healthy' => cdv_retention_healthy($file), 'seenCount' => count($data['seen']),
            'activeDay' => $data['activeDay'], 'berlinDay' => cdv_day(),
            'maintenanceUtc' => isset($data['maintenanceAt']) ? gmdate('Y-m-d\TH:i:s\Z', $data['maintenanceAt']) : null,
            'countsUnchanged' => $data['days'] === json_decode(file_get_contents($root . '/data/expected-counts.json'), true),
            'legacyUnchanged' => file_get_contents($root . '/data/legacy-control.json') === '{"artificial_legacy_count":123}',
            'runs' => $runs], JSON_THROW_ON_ERROR) . "\n";
    } elseif ($action === 'lock') {
        $f = fopen($file . '.lock', 'c');
        if (!$f || !flock($f, LOCK_EX | LOCK_NB)) { throw new RuntimeException('Fixture lock unavailable'); }
        try { sleep(5); } finally { flock($f, LOCK_UN); fclose($f); }
        echo "Controlled lock released.\n";
    } elseif ($action === 'assert-outage') {
        $before = file_get_contents($file);
        if (cdv_retention_healthy($file)) { throw new RuntimeException('Not a real outage'); }
        $blocked = false;
        try { cdv_record($file, cdv_day(), str_repeat('2', 64)); }
        catch (RuntimeException) { $blocked = true; }
        if (!$blocked || file_get_contents($file) !== $before) { throw new RuntimeException('Fail-closed proof failed'); }
        echo "Real overdue maintenance: collection blocked; counts byte-identical.\n";
    } elseif ($action === 'timeout-on') {
        $cli = $root . '/program/daily-visitors-maintenance.php';
        $saved = $cli . '.saved';
        if (file_exists($saved) || is_link($cli) || !rename($cli, $saved)) { throw new RuntimeException('Cannot prepare timeout'); }
        $write($cli, '<?php sleep(25); exit(0);');
        echo "Synthetic slow child installed in isolated fixture only.\n";
    } elseif ($action === 'timeout-off') {
        $cli = $root . '/program/daily-visitors-maintenance.php';
        $saved = $cli . '.saved';
        if (!is_file($saved) || is_link($saved) || file_get_contents($cli) !== '<?php sleep(25); exit(0);'
            || !rename($saved, $cli)) { throw new RuntimeException('Cannot restore child'); }
        echo "Original maintenance child restored.\n";
    } elseif ($action === 'restore-test') {
        $restored = $root . '/restore/daily-visitors.json';
        if (file_exists($restored)) { throw new RuntimeException('Restore fixture already exists'); }
        $old = (new DateTimeImmutable())->modify('-13 days');
        cdv_maintain($restored, $old); cdv_record($restored, cdv_day($old), str_repeat('3', 64), $old);
        $counts = cdv_read($restored)['days']; $blocked = false;
        try { cdv_record($restored, cdv_day(), str_repeat('4', 64)); } catch (RuntimeException) { $blocked = true; }
        if (!$blocked || cdv_retention_healthy($restored)) { throw new RuntimeException('Restore not blocked'); }
        cdv_maintain($restored);
        if (cdv_read($restored)['seen'] !== [] || cdv_read($restored)['days'] !== $counts || !cdv_retention_healthy($restored)) {
            throw new RuntimeException('Restore cleanup mismatch');
        }
        unlink($restored); unlink($restored . '.lock');
        echo "Synthetic 13-day restore: old keys removed, counts preserved, restore files removed.\n";
    } else { throw new RuntimeException('Unknown fixture action'); }
} catch (Throwable) { fwrite(STDERR, "Isolated statistics fixture failed; no private details emitted.\n"); exit(1); }
