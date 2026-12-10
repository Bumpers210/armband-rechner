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
const OFFERS_PER_REQUEST = 24;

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

/** Read one bounded group using the public, rate-limited shop API. */
function requestOffers(array $ids, int $timeoutMs): array
{
    $handle = curl_init(API . '/shop/v3/product-offers?ids=' . implode(',', $ids));
    if (!$handle) throw new \RuntimeException('Cannot start offer request.');
    $body = '';
    if (!curl_setopt_array($handle, [
        CURLOPT_HTTPHEADER => ['Origin: ' . SITE, 'Accept: application/json', 'Cache-Control: no-store'],
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_NOSIGNAL => true,
        CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_CONNECTTIMEOUT_MS => min(2500, $timeoutMs), CURLOPT_TIMEOUT_MS => $timeoutMs,
        CURLOPT_WRITEFUNCTION => static function (\CurlHandle $handle, string $chunk) use (&$body): int {
            if (strlen($body) + strlen($chunk) > MAX_JSON) return 0;
            $body .= $chunk;
            return strlen($chunk);
        },
    ])) throw new \RuntimeException('Cannot configure offer request.');
    curl_exec($handle);
    return ['status' => curl_getinfo($handle, CURLINFO_RESPONSE_CODE), 'result' => curl_errno($handle), 'body' => $body];
}

function fetchOffers(array $ids, int $deadline, ?callable $request = null): array
{
    $request ??= requestOffers(...);
    $offers = [];
    foreach (array_chunk($ids, OFFERS_PER_REQUEST) as $batch) {
        for ($attempt = 0; $attempt < 2; ++$attempt) {
            $remaining = intdiv($deadline - hrtime(true), 1000000);
            if ($remaining <= 0) throw new \RuntimeException('Feed deadline.');
            $reply = $request($batch, min(5000, $remaining));
            if ($reply['result'] === CURLE_OK && $reply['status'] === 200) break;
            $temporaryHttp = $reply['result'] === CURLE_OK && in_array($reply['status'], [500, 502, 503, 504], true);
            $temporaryTransport = in_array($reply['status'], [0, 200], true)
                && in_array($reply['result'], [CURLE_COULDNT_RESOLVE_HOST, CURLE_COULDNT_CONNECT,
                    CURLE_OPERATION_TIMEDOUT, CURLE_SEND_ERROR, CURLE_RECV_ERROR], true);
            if ($attempt > 0 || !($temporaryHttp || $temporaryTransport)) throw new \RuntimeException('Offer unavailable.');
        }
        $response = json_decode($reply['body'], false, 16, JSON_THROW_ON_ERROR);
        $products = $response->products ?? null;
        if (!is_array($products) || count($products) !== count($batch)) throw new \RuntimeException('Incomplete offers.');
        foreach ($products as $product) {
            $id = $product->productId ?? null;
            if (!in_array($id, $batch, true) || isset($offers[$id]) || !($offer = validatedProduct($product, $id))) {
                throw new \RuntimeException('Invalid offer.');
            }
            $offers[$id] = $offer;
        }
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
