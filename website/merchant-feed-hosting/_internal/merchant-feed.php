<?php
declare(strict_types=1);
namespace Carmaja\MerchantFeed;

use const Carmaja\ProductOffers\{API, MAX_JSON};
use function Carmaja\ProductOffers\validatedProduct;

const SITE = 'https://www.carmaja-perlen.de';
const BRAND = 'Carmaja-Perlen';
const GOOG_NS = 'http://base.google.com/ns/1.0';
const MAX_CATALOG_BYTES = 262144;
const FEED_DEADLINE_MS = 22000;
const PARALLEL_OFFERS = 4;

function readCatalog(string $root): array
{
    $file = $root . '/merchant-catalog.json';
    $json = is_link($file) ? false : @file_get_contents($file, false, null, 0, MAX_CATALOG_BYTES + 1);
    if ($json === false || strlen($json) > MAX_CATALOG_BYTES) throw new \RuntimeException('Catalog unavailable.');
    $catalog = json_decode($json, true, 8, JSON_THROW_ON_ERROR);
    $items = $catalog['products'] ?? null;
    if (($catalog['version'] ?? null) !== 1 || !is_array($items) || !array_is_list($items) || !$items) {
        throw new \RuntimeException('Invalid catalog.');
    }
    $skus = [];
    $ids = [];
    foreach ($items as $item) {
        $sku = $item['sku'] ?? '';
        $id = $item['productId'] ?? '';
        $slug = $item['slug'] ?? '';
        $image = $item['image'] ?? '';
        if (!preg_match('/^CP-[0-9]{4}-[0-9]{4}$/D', $sku) || $sku === 'CP-2026-0023' || isset($skus[$sku])
            || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $id) || isset($ids[$id])
            || !preg_match('/^' . strtolower($sku) . '-[a-z0-9-]+$/D', $slug)
            || !preg_match('~^/images/products/' . $sku . '/0[1-5]\.jpg$~D', $image)
            || !is_string($item['title'] ?? null) || trim($item['title']) === ''
            || (array_key_exists('structuredTitle', $item)
                && (!is_string($item['structuredTitle']) || trim($item['structuredTitle']) === ''))
            || !is_string($item['description'] ?? null) || trim($item['description']) === ''
            || !is_file($root . '/armbaender/' . $slug . '/index.html')
            || !is_file($root . $image)) {
            throw new \RuntimeException('Invalid catalog item.');
        }
        $skus[$sku] = true;
        $ids[$id] = true;
    }
    return $items;
}

/** Opens a bounded batch against the fixed public endpoint. The multi handle reuses connections. */
function requestBatch(\CurlMultiHandle $multi, array $ids, int $deadline): array
{
    $handles = [];
    $bodies = [];
    $response = [];
    try {
        foreach ($ids as $id) {
            $remaining = intdiv($deadline - hrtime(true), 1000000);
            if ($remaining <= 0) throw new \RuntimeException('Feed deadline.');

            $handle = curl_init(API . '/shop/v3/products/' . $id);
            if ($handle === false) throw new \RuntimeException('Cannot start offer request.');
            $bodies[$id] = '';
            $configured = curl_setopt_array($handle, [
                CURLOPT_HTTPHEADER => ['Origin: ' . SITE, 'Accept: application/json', 'Cache-Control: no-store'],
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_NOSIGNAL => true,
                CURLOPT_SSL_VERIFYHOST => 2,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_CONNECTTIMEOUT_MS => min(2500, $remaining),
                CURLOPT_TIMEOUT_MS => min(3500, $remaining),
                CURLOPT_WRITEFUNCTION => static function (\CurlHandle $handle, string $chunk) use (&$bodies, $id): int {
                    if (strlen($bodies[$id]) + strlen($chunk) > MAX_JSON) return 0;
                    $bodies[$id] .= $chunk;
                    return strlen($chunk);
                },
            ]);
            if (!$configured || curl_multi_add_handle($multi, $handle) !== CURLM_OK) {
                throw new \RuntimeException('Cannot configure offer request.');
            }
            $handles[$id] = $handle;
        }
        do {
            if (hrtime(true) >= $deadline || curl_multi_exec($multi, $running) !== CURLM_OK) {
                throw new \RuntimeException('Offer batch unavailable.');
            }
            if ($running && curl_multi_select($multi, 0.1) < 0) usleep(10000);
        } while ($running);

        $results = [];
        while ($info = curl_multi_info_read($multi)) {
            $results[spl_object_id($info['handle'])] = $info['result'];
        }
        foreach ($handles as $id => $handle) {
            $response[$id] = [
                'status' => curl_getinfo($handle, CURLINFO_RESPONSE_CODE),
                'result' => $results[spl_object_id($handle)] ?? CURLE_FAILED_INIT,
                'body' => $bodies[$id],
            ];
        }
    } finally {
        foreach ($handles as $handle) curl_multi_remove_handle($multi, $handle);
    }
    return $response;
}

function fetchOffers(array $ids, int $deadline): array
{
    if (!extension_loaded('curl')) throw new \RuntimeException('PHP cURL unavailable.');
    $multi = curl_multi_init();
    $offers = [];
    try {
        $pending = $ids;
        for ($attempt = 0; $pending && $attempt < 2; ++$attempt) {
            $retry = [];
            foreach (array_chunk($pending, PARALLEL_OFFERS) as $batch) {
                foreach (requestBatch($multi, $batch, $deadline) as $id => $result) {
                    if ($result['result'] === CURLE_OK && $result['status'] === 200) {
                        $offers[$id] = json_decode($result['body'], false, 16, JSON_THROW_ON_ERROR)->product ?? null;
                        continue;
                    }
                    $temporaryHttp = $result['result'] === CURLE_OK && in_array($result['status'], [500, 502, 503, 504], true);
                    $temporaryTransport = in_array($result['status'], [0, 200], true)
                        && in_array($result['result'], [CURLE_COULDNT_RESOLVE_HOST, CURLE_COULDNT_CONNECT,
                            CURLE_OPERATION_TIMEDOUT, CURLE_SEND_ERROR, CURLE_RECV_ERROR], true);
                    if ($attempt === 0 && ($temporaryHttp || $temporaryTransport)) {
                        $retry[] = $id;
                        continue;
                    }
                    throw new \RuntimeException('Offer unavailable.');
                }
            }
            $pending = $retry;
        }
    } finally {
        curl_multi_close($multi);
    }
    return $offers;
}

function xmlText(string $value): string
{
    $clean = preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', $value);
    return htmlspecialchars($clean ?? '', ENT_QUOTES | ENT_XML1, 'UTF-8');
}

function renderFeed(array $items, array $offers): string
{
    $xml = ['<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:g="' . GOOG_NS . '">', '  <channel>',
        '    <title>' . BRAND . '</title>', '    <link>' . SITE . '/armbaender/</link>',
        '    <description>Kaufartikel von Carmaja-Perlen</description>'];
    foreach ($items as $item) {
        $offer = validatedProduct($offers[$item['productId']] ?? null, $item['productId']);
        if ($offer === null) throw new \RuntimeException('Invalid offer.');
        $price = intdiv($offer->priceMinor, 100) . '.' . str_pad((string) ($offer->priceMinor % 100), 2, '0', STR_PAD_LEFT);
        $attributes = ['id' => $item['sku'], 'title' => $item['title'], 'description' => $item['description'],
            'link' => SITE . '/armbaender/' . $item['slug'] . '/', 'image_link' => SITE . $item['image'],
            'brand' => BRAND, 'condition' => 'new',
            'availability' => $offer->available ? 'in_stock' : 'out_of_stock', 'price' => $price . ' EUR'];
        $xml[] = '    <item>';
        foreach ($attributes as $name => $value) {
            if ($name === 'title' && isset($item['structuredTitle'])) {
                $xml[] = '      <g:structured_title><g:digital_source_type>trained_algorithmic_media</g:digital_source_type>'
                    . '<g:content>' . xmlText($item['structuredTitle']) . '</g:content></g:structured_title>';
            } else {
                $xml[] = "      <g:$name>" . xmlText($value) . "</g:$name>";
            }
        }
        $xml[] = '    </item>';
    }
    return implode("\n", [...$xml, '  </channel>', '</rss>', '']);
}

function respond(string $root, string $requestUri, string $method, callable $loadOffers): array
{
    $headers = ['Cache-Control' => 'no-store', 'X-Content-Type-Options' => 'nosniff',
        'X-Robots-Tag' => 'noindex'];
    if (explode('?', $requestUri, 2)[0] !== '/merchant-feed.xml') {
        return ['status' => 404, 'headers' => $headers, 'body' => ''];
    }
    if (!in_array($method, ['GET', 'HEAD'], true)) {
        return ['status' => 405, 'headers' => $headers + ['Allow' => 'GET, HEAD'], 'body' => ''];
    }
    try {
        $catalog = readCatalog($root);
        $deadline = hrtime(true) + FEED_DEADLINE_MS * 1000000;
        $body = renderFeed($catalog, $loadOffers(array_column($catalog, 'productId'), $deadline));
        return ['status' => 200, 'headers' => $headers + ['Content-Type' => 'application/rss+xml; charset=utf-8'],
            'body' => $method === 'HEAD' ? '' : $body];
    } catch (\Throwable) {
        return ['status' => 503, 'headers' => $headers + ['Content-Type' => 'text/plain; charset=utf-8',
            'Retry-After' => '60'], 'body' => $method === 'HEAD' ? '' : "Der Produktfeed ist vorübergehend nicht verfügbar.\n"];
    }
}
