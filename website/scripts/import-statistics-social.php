<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { exit(1); }

// Input columns are Buffer Visibility (views, followers) or Metricool PIEV01, PIEV06, then YYYYMMDD.
function social_count(mixed $value): int
{
    if (is_string($value) && preg_match('/^\d{1,10}(?:\.0+)?$/D', $value)) { $value = (int) $value; }
    if (!is_int($value) || $value < 0 || $value > 9999999999) { throw new InvalidArgumentException(); }
    return $value;
}

function social_merge(array $old, array $incoming, DateTimeImmutable $now): array
{
    $now = $now->setTimezone(new DateTimeZone('Europe/Berlin'));
    $stamp = $now->format(DATE_ATOM);
    if (!$old) {
        $old = ['version'=>1, 'kind'=>'social-daily', 'environment'=>'live', 'channels'=>[]];
    }
    if (($old['kind'] ?? '') !== 'social-daily' || ($old['version'] ?? 0) !== 1 ||
        ($old['environment'] ?? '') !== 'live' || !is_array($old['channels'] ?? null) ||
        !$incoming || array_diff(array_keys($incoming), ['buffer','metricool'])) { throw new InvalidArgumentException(); }
    foreach ($incoming as $source => $data) {
        [$name, $id, $account] = $source === 'buffer'
            ? ['instagram','account','carmaja_perlen'] : ['pinterest','brand',8220155];
        $rows = $data['rows'] ?? null;
        if (($data[$id] ?? null) !== $account || !is_array($rows) || !array_is_list($rows) ||
            !$rows || count($rows) > 90) { throw new InvalidArgumentException(); }
        $days = $old['channels'][$name]['days'] ?? [];
        $seen = [];
        foreach ($rows as $row) {
            if (!is_array($row) || !array_is_list($row) || count($row) !== 3 ||
                !is_string($row[2]) || !preg_match('/^\d{8}$/D', $row[2])) { throw new InvalidArgumentException(); }
            $date = DateTimeImmutable::createFromFormat('!Ymd', $row[2], $now->getTimezone());
            if (!$date || $date->format('Ymd') !== $row[2] || $date >= $now->setTime(0,0) ||
                $date < $now->modify('-91 days')->setTime(0,0)) { throw new InvalidArgumentException(); }
            $key = $date->format('Y-m-d');
            $pair = [social_count($row[0]), $row[1] === null ? null : social_count($row[1])];
            if (isset($seen[$key]) && $seen[$key] !== $pair) { throw new InvalidArgumentException(); }
            $seen[$key] = $pair;
            $days[$key] = [$pair[0], $pair[1] ?? $days[$key][1] ?? null];
        }
        ksort($days);
        $old['channels'][$name] = ['source'=>$source, 'account'=>$account, 'readAt'=>$stamp, 'days'=>$days];
    }
    $old['generatedAt'] = $stamp;
    return $old;
}

function social_save(string $file, array $input): void
{
    umask(0077);
    if (is_link($file) || is_link($file . '.lock') || !is_dir(dirname($file))) { throw new RuntimeException(); }
    $lock = fopen($file . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { throw new RuntimeException(); }
    $tmp = null;
    try {
        $old = [];
        if (is_file($file)) {
            $old = json_decode(file_get_contents($file), true, 12, JSON_THROW_ON_ERROR);
            if (!$old || !is_array($old)) { throw new RuntimeException(); }
        }
        $result = social_merge($old, $input, new DateTimeImmutable());
        $json = json_encode($result, JSON_THROW_ON_ERROR);
        $tmp = tempnam(dirname($file), '.social-');
        if (!$tmp || realpath(dirname($tmp)) !== realpath(dirname($file)) ||
            file_put_contents($tmp, $json) !== strlen($json) || !chmod($tmp, 0600) ||
            file_get_contents($tmp) !== $json || !rename($tmp, $file)) { throw new RuntimeException(); }
        $tmp = null;
        if (file_get_contents($file) !== $json) { throw new RuntimeException(); }
        foreach ($result['channels'] as $name => $channel) {
            $days = $channel['days'];
            echo $name, ' ', isset($input[$channel['source']]) ? 'updated' : 'retained',
                ' ', count($days), ' ', array_key_last($days), PHP_EOL;
        }
    } finally {
        if ($tmp && is_file($tmp)) { unlink($tmp); }
        fclose($lock);
    }
}

if (defined('CARMAJA_SOCIAL_TEST')) { return; }
try {
    $file = match ($argv[1] ?? '') {
        '--live' => '/home/www/carmaja-production-stats-maintenance/dashboard-cache/social-daily.json',
        '--preview' => getcwd() . '/social-daily.json',
        default => throw new InvalidArgumentException(),
    };
    $raw = stream_get_contents(STDIN, 32769);
    if (strlen($raw) > 32768) { throw new InvalidArgumentException(); }
    social_save($file, json_decode($raw, true, 10, JSON_THROW_ON_ERROR));
} catch (Throwable) {
    fwrite(STDERR, "Social import failed. Check source, dates and private storage.\n");
    exit(1);
}
