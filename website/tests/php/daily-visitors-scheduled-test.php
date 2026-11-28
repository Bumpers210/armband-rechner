<?php
declare(strict_types=1);
require $argv[1] ?? dirname(__DIR__, 2) . '/scripts/daily-visitors-scheduled.php';
$root = sys_get_temp_dir() . '/carmaja-scheduled-' . bin2hex(random_bytes(8));
mkdir($root, 0700);
$root = str_replace('\\', '/', realpath($root));
foreach (['config', 'logs', 'program', 'web'] as $dir) { mkdir($root . '/' . $dir, 0700); }
$n = 0;
function test_dvs(bool $ok, string $message): void { global $n; if (!$ok) { throw new RuntimeException($message); } ++$n; }
function dvs_remove_test(string $path): void {
    if (is_link($path) || !is_dir($path)) { unlink($path); return; }
    foreach (scandir($path) as $item) { if ($item !== '.' && $item !== '..') { dvs_remove_test($path . '/' . $item); } }
    rmdir($path);
}
try {
    // realpath uses the native separator on Windows.
    $root = realpath($root);
    file_put_contents($root . '/config/daily-visitors.php', '<?php return [];');
    file_put_contents($root . '/program/daily-visitors-maintenance.php', '<?php exit(0);');
    $config = ['format' => 'daily-visitors-operations-v1', 'environment' => 'isolated_test',
        'webroot' => realpath($root . '/web'), 'pingUrl' => 'https://hc-ping.com/00000000-0000-0000-0000-000000000000'];
    $save = function (array $data) use ($root): void {
        file_put_contents($root . '/config/operations.json', json_encode($data)); chmod($root . '/config/operations.json', 0600); clearstatcache();
    };
    $save($config);
    $signals = [];
    $sender = function (string $url, bool $ok) use (&$signals): bool { $signals[] = $ok; return true; };
    test_dvs(dvs_run($root, 'prune', fn() => 0, $sender) === 0 && $signals === [], 'Prune cannot send an unconditional healthy signal');
    test_dvs(dvs_run($root, 'observe', fn() => 0, $sender) === 0 && $signals === [true], 'Healthy observation');
    test_dvs(dvs_run($root, 'observe', fn() => 1, $sender) === 1 && $signals === [true, false], 'Unhealthy observation sends failure');
    test_dvs(dvs_run($root, 'observe', fn() => 124, $sender) === 124 && $signals === [true, false, false], 'Timeout cannot look healthy');
    test_dvs(dvs_run($root, 'observe', fn() => 0, fn() => false) === 69, 'Unconfirmed signal delivery is failure');
    $calls = 0;
    test_dvs(dvs_run($root, 'observe', function () use (&$calls): int { return ++$calls === 1 ? 1 : 0; }, $sender) === 0 && $calls === 2, 'Single retry');
    $log = (string) file_get_contents($root . '/logs/runs.jsonl');
    test_dvs(!str_contains($log, 'hc-ping') && !str_contains($log, $root) && !str_contains($log, '00000000'), 'No URL or private path in runlog');
    $records = array_map(fn($line) => json_decode($line, true, 8, JSON_THROW_ON_ERROR), explode("\n", trim($log)));
    test_dvs(count($records) === 12 && $records[0]['phase'] === 'start' && $records[1]['phase'] === 'end', 'Paired start/end runlog');
    test_dvs($records[5]['attempts'] === 2 && $records[7]['attempts'] === 1, 'Bounded retries, no timeout retry');
    foreach (['http://hc-ping.com/00000000-0000-0000-0000-000000000000', 'https://example.invalid/secret', $config['pingUrl'] . '?log=secret', $config['pingUrl'] . '/fail'] as $bad) {
        $save([...$config, 'pingUrl' => $bad]);
        try { dvs_config($root); throw new LogicException('Unexpected URL accepted'); } catch (RuntimeException) { test_dvs(true, 'Reject unsafe ping URL'); }
    }
    $save($config);
    test_dvs(dvs_process([PHP_BINARY, '-r', 'fwrite(STDOUT,"private-value");fwrite(STDERR,"private-value");exit(7);'], getenv()) === 7, 'Discard private child output');
    $started = microtime(true);
    test_dvs(dvs_process([PHP_BINARY, '-r', 'sleep(5);'], getenv(), 0.15) === 124 && microtime(true) - $started < 2, 'Real child hard timeout');
    if (PHP_OS_FAMILY !== 'Windows') {
        chmod($root . '/config/operations.json', 0644); clearstatcache();
        try { dvs_config($root); throw new LogicException('Unexpected permissions accepted'); } catch (RuntimeException) { test_dvs(true, 'Reject exposed config'); }
    }
} finally { dvs_remove_test($root); }
test_dvs(!file_exists($root), 'Complete artificial fixture cleanup');
echo "Scheduled observer: $n checks passed; no network used; fixtures removed.\n";
