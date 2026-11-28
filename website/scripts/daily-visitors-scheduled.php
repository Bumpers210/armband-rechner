<?php
declare(strict_types=1);

// Private CLI only. No public route, credentials in argv, or visitor payloads.
function dvs_private_file(string $path, string $root): string
{
    $path = str_replace('\\', '/', $path); $root = str_replace('\\', '/', $root);
    if (is_link($path) || str_replace('\\', '/', (string) realpath($path)) !== $path || !is_file($path)
        || !str_starts_with($path, $root . '/')) {
        throw new RuntimeException('Private file unavailable');
    }
    return $path;
}

function dvs_config(string $root): array
{
    $root = str_replace('\\', '/', $root);
    if (str_replace('\\', '/', (string) realpath($root)) !== $root || is_link($root)) { throw new RuntimeException('Invalid root'); }
    $path = dvs_private_file($root . '/config/operations.json', $root);
    if (PHP_OS_FAMILY !== 'Windows' && (fileperms($path) & 0777) !== 0600) { throw new RuntimeException('Private permissions required'); }
    $config = json_decode((string) file_get_contents($path), true, 8, JSON_THROW_ON_ERROR);
    if (($config['format'] ?? null) !== 'daily-visitors-operations-v1'
        || !in_array($config['environment'] ?? null, ['isolated_test', 'production'], true)
        || !is_string($config['pingUrl'] ?? null)
        || !preg_match('#^https://hc-ping\.com/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$#D', $config['pingUrl'])
        || !is_string($config['webroot'] ?? null)
        || realpath($config['webroot']) !== $config['webroot']
        || is_link($config['webroot'])
        || $root === str_replace('\\', '/', $config['webroot']) || str_starts_with($root, str_replace('\\', '/', $config['webroot']) . '/')) {
        throw new RuntimeException('Invalid operations configuration');
    }
    foreach (['config/daily-visitors.php', 'program/daily-visitors-maintenance.php'] as $file) { dvs_private_file($root . '/' . $file, $root); }
    if (str_replace('\\', '/', (string) realpath($root . '/logs')) !== $root . '/logs' || is_link($root . '/logs')) { throw new RuntimeException('Invalid log directory'); }
    return $config;
}

function dvs_log(string $root, array $record): void
{
    $path = $root . '/logs/runs.jsonl';
    if (is_link($path)) { throw new RuntimeException('Invalid runlog'); }
    $mask = umask(0077);
    try {
        $handle = fopen($path, 'ab');
        if ($handle === false) { throw new RuntimeException('Runlog unavailable'); }
        try {
            if (!flock($handle, LOCK_EX | LOCK_NB)) { throw new RuntimeException('Runlog busy'); }
            $line = json_encode($record, JSON_THROW_ON_ERROR) . "\n";
            if (fwrite($handle, $line) !== strlen($line) || !fflush($handle)) { throw new RuntimeException('Runlog write failed'); }
        } finally { fclose($handle); }
    } finally { umask($mask); }
}

// Discard child output at the OS boundary, without potentially blocking pipes.
function dvs_process(array $command, array $environment, float $seconds = 10): int
{
    $null = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
    $process = proc_open($command, [['pipe', 'r'], ['file', $null, 'w'], ['file', $null, 'w']], $pipes, null, $environment, ['bypass_shell' => true]);
    if (!is_resource($process)) { return 70; }
    fclose($pipes[0]);
    $deadline = microtime(true) + $seconds;
    $exit = 70;
    try {
        do {
            $state = proc_get_status($process);
            if (!$state['running']) { $exit = $state['exitcode']; break; }
            if (microtime(true) >= $deadline) { proc_terminate($process, 9); $exit = 124; break; }
            usleep(20_000);
        } while (true);
    } finally { proc_close($process); }
    return $exit;
}

function dvs_ping(string $url, bool $healthy): bool
{
    // Empty POST: no visitor data, filenames, diagnostics or recipient address.
    $curl = curl_init($url . ($healthy ? '' : '/fail'));
    if ($curl === false) { return false; }
    try {
        curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '',
            CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 6,
            CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'Carmaja-Retention-Monitor/1']);
        $result = curl_exec($curl);
        // HTTP 200 also occurs for an unknown check/rate limit; require exact OK.
        return curl_getinfo($curl, CURLINFO_RESPONSE_CODE) === 200 && $result === 'OK';
    } finally { curl_close($curl); }
}

function dvs_run(string $root, string $action, ?callable $runner = null, ?callable $sender = null): int
{
    if (!in_array($action, ['prune', 'observe'], true)) { throw new InvalidArgumentException('Invalid action'); }
    $config = dvs_config($root);
    $started = microtime(true);
    $run = bin2hex(random_bytes(8));
    $common = ['format' => 'daily-visitors-run-v1', 'run' => $run, 'action' => $action];
    dvs_log($root, $common + ['phase' => 'start', 'utc' => gmdate('Y-m-d\TH:i:s\Z')]);
    $runner ??= 'dvs_process'; $sender ??= 'dvs_ping';
    $environment = getenv();
    $environment['CARMAJA_DAILY_VISITORS_CONFIG'] = $root . '/config/daily-visitors.php';
    $environment['CARMAJA_DAILY_VISITORS_WEBROOT'] = $config['webroot'];
    $command = [PHP_BINARY, '-d', 'display_errors=0', '-d', 'log_errors=0',
        $root . '/program/daily-visitors-maintenance.php', $action === 'prune' ? 'prune' : 'status'];
    $exit = $runner($command, $environment, 10);
    $attempts = 1;
    // One bounded retry to tolerate a transient writer lock, never an endless loop.
    if ($action === 'observe' && $exit !== 0 && $exit !== 124) {
        usleep(250_000); $exit = $runner($command, $environment, 10); $attempts++;
    }
    $delivery = null;
    if ($action === 'observe') { $delivery = $sender($config['pingUrl'], $exit === 0); }
    $result = $exit === 0 && $delivery !== false ? 0 : ($exit === 0 ? 69 : $exit);
    dvs_log($root, $common + ['phase' => 'end', 'utc' => gmdate('Y-m-d\TH:i:s\Z'),
        'durationMs' => (int) round((microtime(true) - $started) * 1000),
        'exit' => $result, 'attempts' => $attempts, 'signalAccepted' => $delivery]);
    return $result;
}

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    ini_set('display_errors', '0'); ini_set('log_errors', '0');
    try {
        $result = dvs_run(dirname(__DIR__), $argv[1] ?? 'prune');
        echo $result === 0 ? "Daily visitor scheduled check: OK\n" : "Daily visitor scheduled check: unavailable\n";
        exit($result);
    } catch (Throwable) { fwrite(STDERR, "Daily visitor scheduled check: unavailable\n"); exit(1); }
}
