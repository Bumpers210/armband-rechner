<?php
declare(strict_types=1);

// Nur lokal per CLI. Ausgabe in eine private Datei außerhalb des Webroots umleiten.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
if (!defined('CARMAJA_STATISTICS_CONTEXT')) { define('CARMAJA_STATISTICS_CONTEXT', true); }
require_once dirname(__DIR__) . '/hosting/statistik/report.php';

function cs_metricool_import(array $input): array
{
    $period = cs_period(['period'=>'custom', 'from'=>$input['from'] ?? null, 'to'=>$input['to'] ?? null]);
    $read = new DateTimeImmutable($input['readAt'] ?? 'invalid');
    if ($read < $period['end'] || $read > new DateTimeImmutable('+5 minutes')
        || ($input['timezone'] ?? '') !== 'Europe/Berlin'
        || ($input['columns'] ?? []) !== ['PIPO02','PIPO03','PIPO05','PIPO07','PIPO08','PIPO09','PIPO10','PIPO11']
        || !is_array($input['rows'] ?? null)) {
        throw new InvalidArgumentException();
    }
    $posts = [];
    foreach ($input['rows'] as $row) {
        if (!is_array($row) || !array_is_list($row) || count($row) !== 8) { throw new InvalidArgumentException(); }
        [$time, $title, $id, $url] = $row;
        $date = DateTimeImmutable::createFromFormat('!YmdHis', $time, $period['start']->getTimezone());
        if (!$date || $date->format('YmdHis') !== $time || $date < $period['start'] || $date >= $period['end']
            || !is_string($title) || !is_string($id) || !cs_social_url($url, 'pinterest')
            || trim(parse_url($url, PHP_URL_PATH), '/') !== 'pin/' . $id) {
            throw new InvalidArgumentException();
        }
        $metrics = ['window'=>'period', 'from'=>$input['from'], 'to'=>$input['to']];
        foreach (['impressions','saves','pinClicks','outboundClicks'] as $i => $field) {
            $value = $row[$i + 4];
            if ($value === null || $value === '') { continue; }
            if (!is_int($value) && !is_string($value)) { throw new InvalidArgumentException(); }
            $number = filter_var($value, FILTER_VALIDATE_INT, ['options'=>['min_range'=>0]]);
            if ($number === false) { throw new InvalidArgumentException(); }
            $metrics[$field] = $number;
        }
        $post = ['platform'=>'pinterest', 'id'=>$id, 'status'=>'published', 'title'=>$title,
            'url'=>'https://www.pinterest.com/pin/' . $id . '/', 'publishedAt'=>$date->format(DATE_ATOM),
            'readAt'=>$read->format(DATE_ATOM), 'metrics'=>$metrics];
        $mapping = $input['mapping'][$id] ?? [];
        if (isset($mapping['sku']) && preg_match('/^CP-\d{4}-\d{4}$/D', $mapping['sku'])) { $post['sku'] = $mapping['sku']; }
        if (is_string($mapping['variant'] ?? null)) { $post['variant'] = $mapping['variant']; }
        if (isset($posts[$id]) && $posts[$id] !== $post) { throw new InvalidArgumentException(); }
        $posts[$id] = $post;
    }
    return ['version'=>1, 'kind'=>'marketing', 'environment'=>'live', 'generatedAt'=>$read->format(DATE_ATOM),
        'platforms'=>['pinterest'=>['status'=>'ok'], 'instagram'=>['status'=>'disconnected']], 'posts'=>array_values($posts)];
}

if (realpath($_SERVER['SCRIPT_FILENAME']) === __FILE__) {
    try {
        $data = cs_metricool_import(json_decode(stream_get_contents(STDIN), true, 16, JSON_THROW_ON_ERROR));
        echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), PHP_EOL;
    } catch (Throwable) {
        fwrite(STDERR, "Pinterest-Abruf unvollständig oder ungültig. Bisherigen Stand beibehalten.\n");
        exit(1);
    }
}
