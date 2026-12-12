<?php
declare(strict_types=1);
namespace Carmaja\ProductOffers;

const SITE = 'https://www.carmaja-perlen.de';
const API = 'https://api.carmaja-perlen.de';
const MAX_JSON = 32768;

function validatedProduct(mixed $value, string $id): ?object
{
    if (!is_object($value) || ($value->productId ?? null) !== $id
        || ($value->currency ?? null) !== 'eur'
        || !is_int($value->priceMinor ?? null) || $value->priceMinor <= 0 || $value->priceMinor > 9007199254740991
        || !is_bool($value->available ?? null)
        || !is_int($value->availableQuantity ?? null) || $value->availableQuantity < 0 || $value->availableQuantity > 9007199254740991
        || ($value->available && $value->availableQuantity === 0)) return null;
    // Copy only the same public fields consumed by the browser, never API internals.
    return (object) ['productId' => $id, 'priceMinor' => $value->priceMinor, 'currency' => 'eur',
        'available' => $value->available, 'availableQuantity' => $value->availableQuantity];
}

// The web process never includes the shop bootstrap. Only a public UUID crosses
// the process boundary, not the request, its headers or the CGI environment.
function readLocalOffer(string $id, ?callable $run = null): object
{
    if (!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $id)) {
        throw new \RuntimeException('Invalid product.');
    }
    $reader = '/home/www/carmaja-private-shop/product-offer-reader.php';
    $command = ['/usr/bin/timeout', '--foreground', '--signal=KILL', '1.5s',
        '/usr/bin/php8.4', '-d', 'display_errors=0', '-d', 'log_errors=0', $reader, $id];
    if ($run === null) {
        if (realpath($reader) !== $reader || !is_file($reader) || !is_readable($reader)) {
            throw new \RuntimeException('Reader unavailable.');
        }
        $run = static function (array $command) use ($reader): array {
            $child = proc_open($command, [0 => ['file', '/dev/null', 'r'],
                1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, dirname($reader), []);
            if (!is_resource($child)) throw new \RuntimeException('Reader unavailable.');
            try {
                $body = stream_get_contents($pipes[1], 1025);
            } finally {
                fclose($pipes[1]);
                $status = proc_close($child);
            }
            return [$status, $body];
        };
    }
    [$status, $body] = $run($command);
    if ($status !== 0 || !is_string($body) || strlen($body) > 1024) throw new \RuntimeException('Offer unavailable.');
    $offer = validatedProduct(json_decode($body, false, 8, JSON_THROW_ON_ERROR), $id);
    if ($offer === null) throw new \RuntimeException('Invalid offer.');
    return $offer;
}

function readPublicApi(string $url, int $timeoutMs): array
{
    $handle = curl_init($url);
    if (!$handle) throw new \RuntimeException('Offer unavailable.');
    $body = '';
    if (!curl_setopt_array($handle, [
        CURLOPT_HTTPGET => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_NOSIGNAL => true,
        CURLOPT_HTTPHEADER => ['Origin: ' . SITE, 'Accept: application/json', 'Cache-Control: no-store'],
        CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_CONNECTTIMEOUT_MS => min(800, $timeoutMs), CURLOPT_TIMEOUT_MS => $timeoutMs,
        CURLOPT_WRITEFUNCTION => static function (\CurlHandle $handle, string $chunk) use (&$body): int {
            if (strlen($body) + strlen($chunk) > MAX_JSON) return 0;
            $body .= $chunk;
            return strlen($chunk);
        },
    ])) throw new \RuntimeException('Offer unavailable.');
    curl_exec($handle);
    $status = curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    $error = curl_errno($handle);
    // Never use a partial body. Certificate errors, oversized replies and
    // permanent HTTP failures are not grounds for a second connection.
    if ($error !== CURLE_OK) {
        if (!in_array($status, [0, 200], true) || !in_array($error, [
            CURLE_COULDNT_RESOLVE_HOST, CURLE_COULDNT_CONNECT, CURLE_OPERATION_TIMEDOUT,
            CURLE_SEND_ERROR, CURLE_RECV_ERROR, CURLE_GOT_NOTHING, CURLE_PARTIAL_FILE,
        ], true)) throw new \RuntimeException('Offer unavailable.');
        return ['status' => 0, 'body' => null];
    }
    return ['status' => $status, 'body' => $body];
}

function fetchLiveProduct(string $id, ?callable $transport = null, ?callable $clock = null): object
{
    if (!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $id)) throw new \RuntimeException('Invalid product.');
    $transport ??= readPublicApi(...);
    $clock ??= static fn(): int => hrtime(true);
    // One monotonic budget for DNS, connection, TLS, body and optional retry.
    $deadline = $clock() + 3000000000;
    for ($attempt = 0; $attempt < 2; $attempt++) {
        $remaining = intdiv($deadline - $clock(), 1000000);
        if ($remaining <= 0) break;
        $reply = $transport(API . '/shop/v3/products/' . $id, $attempt === 0 ? min(1200, $remaining) : $remaining);
        if ($clock() >= $deadline) break;
        $code = $reply['status'] ?? null;
        if (in_array($code, [0, 500, 502, 503, 504], true)) continue;
        $body = $reply['body'] ?? null;
        if ($code !== 200 || !is_string($body) || strlen($body) > MAX_JSON) break;
        $response = json_decode($body, false, 16, JSON_THROW_ON_ERROR);
        $product = validatedProduct($response->product ?? null, $id);
        if ($product === null) throw new \RuntimeException('Invalid offer.');
        return $product;
    }
    throw new \RuntimeException('Offer unavailable.');
}

function json(object|null $value): string
{
    return str_replace('<', '\u003c', json_encode($value,
        JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS));
}
function headers(): array
{
    return ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store',
        'X-Content-Type-Options' => 'nosniff'];
}
function failure(int $status): array
{
    return ['status' => $status, 'headers' => headers() + ($status === 503 ? ['Retry-After' => '60'] : []),
        'body' => '<!doctype html><html lang="de"><title>Produktseite</title><p>'
            . ($status === 404 ? 'Diese Seite wurde nicht gefunden.' : 'Die Produktseite ist momentan nicht erreichbar. Bitte später erneut versuchen.') . '</p></html>'];
}
function scriptPattern(string $id, string $type): string
{
    return '~(<script\b(?=[^>]*\bid="' . preg_quote($id, '~') . '")(?=[^>]*\btype="'
        . preg_quote($type, '~') . '")[^>]*>)(.*?)(</script>)~s';
}
function replaceScript(string $html, string $id, string $type, string $body): string
{
    $result = preg_replace_callback(scriptPattern($id, $type), static fn(array $m): string => $m[1] . $body . $m[3], $html, -1, $count);
    if ($result === null || $count !== 1) throw new \RuntimeException('Invalid template.');
    return $result;
}

/** Reads the active export and a live public projection; writes no files or commerce data. */
function render(string $root, string $requestUri, string $method, callable $loadProduct): array
{
    if (!in_array($method, ['GET', 'HEAD'], true)) return ['status' => 405, 'headers' => headers() + ['Allow' => 'GET, HEAD'], 'body' => ''];
    $path = parse_url($requestUri, PHP_URL_PATH);
    if (!is_string($path) || strlen($requestUri) > 4096
        || !preg_match('~^/armbaender/(cp-[0-9]{4}-[0-9]{4}-[a-z0-9-]{1,140})/(index\.html)?$~D', $path, $route)) return failure(404);
    $realRoot = realpath($root);
    $directory = $realRoot . DIRECTORY_SEPARATOR . 'armbaender' . DIRECTORY_SEPARATOR . $route[1];
    $file = $directory . DIRECTORY_SEPARATOR . 'index.html';
    $realFile = realpath($file);
    if ($realRoot === false || $realFile === false || is_link($realRoot . DIRECTORY_SEPARATOR . 'armbaender')
        || is_link($directory) || is_link($file) || !str_starts_with($realFile, $realRoot . DIRECTORY_SEPARATOR)) return failure(404);
    $canonicalPath = '/armbaender/' . $route[1] . '/';
    if (!empty($route[2])) return ['status' => 301, 'headers' => headers() + ['Location' => $canonicalPath], 'body' => ''];
    try {
        $html = @file_get_contents($realFile, false, null, 0, 2000001);
        if ($html === false || strlen($html) > 2000000) throw new \RuntimeException('Invalid template.');
        if (!preg_match('/\bdata-product-id="([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})"/', $html, $match)) throw new \RuntimeException('Invalid template.');
        $id = $match[1];
        $seedId = 'cmj-offer-seed-' . $id;
        $schemaId = 'cmj-offer-schema-' . $id;
        // Informational pages without a buying section keep their existing static behavior.
        if (!str_contains($html, 'id="' . $seedId . '"')) return ['status' => 200, 'headers' => headers(), 'body' => $html];
        if (!preg_match(scriptPattern($seedId, 'application/json'), $html, $seedMatch)
            || trim($seedMatch[2]) !== 'null'
            || !preg_match(scriptPattern($schemaId, 'application/ld+json'), $html, $schemaMatch)) throw new \RuntimeException('Invalid template.');
        $schema = json_decode($schemaMatch[2], false, 32, JSON_THROW_ON_ERROR);
        if (($schema->{'@type'} ?? '') !== 'Product' || ($schema->url ?? '') !== SITE . $canonicalPath
            || strtolower($schema->sku ?? '') !== substr($route[1], 0, 12)) throw new \RuntimeException('Invalid product template.');
        preg_match_all('~<script\b(?=[^>]*\btype="application/ld\+json")[^>]*>(.*?)</script>~s', $html, $scripts);
        $organization = null;
        foreach ($scripts[1] as $raw) {
            $value = json_decode($raw, false, 32, JSON_THROW_ON_ERROR);
            if (($value->{'@type'} ?? '') === 'Organization') $organization = $value;
        }
        if (($organization->{'@id'} ?? '') !== SITE . '/#organization'
            || !is_object($organization->hasMerchantReturnPolicy ?? null)
            || !is_string($organization->hasShippingService->{'@id'} ?? null)) throw new \RuntimeException('Published policies unavailable.');
        $live = null;
        try { $live = validatedProduct($loadProduct($id), $id); } catch (\Throwable) { /* No stale/fabricated fallback. */ }
        $seed = (object) ['version' => 1, 'product' => $live, 'failed' => $live === null];
        if ($live !== null) {
            $schema->offers = (object) [
                'seller' => (object) ['@id' => $organization->{'@id'}],
                'hasMerchantReturnPolicy' => $organization->hasMerchantReturnPolicy,
                'shippingDetails' => (object) ['@type' => 'OfferShippingDetails',
                    'hasShippingService' => (object) ['@id' => $organization->hasShippingService->{'@id'}]],
                '@type' => 'Offer', 'url' => $schema->url,
                'price' => intdiv($live->priceMinor, 100) . '.' . str_pad((string) ($live->priceMinor % 100), 2, '0', STR_PAD_LEFT),
                'priceCurrency' => 'EUR', 'availability' => 'https://schema.org/' . ($live->available ? 'InStock' : 'OutOfStock'),
                'itemCondition' => 'https://schema.org/NewCondition',
            ];
            $price = number_format($live->priceMinor / 100, 2, ',', '.') . "\u{00a0}€";
            $box = '<p class="shop-price">' . $price . '</p><p class="shop-message">'
                . ($live->available ? 'Verfügbar' : 'Vorübergehend nicht verfügbar') . '</p>';
        } else {
            unset($schema->offers);
            $box = '<div><p class="shop-message">Preis und Verfügbarkeit sind momentan nicht erreichbar.</p>'
                . '<button class="v2-text-link" type="button">Erneut prüfen</button></div>';
        }
        $html = replaceScript($html, $seedId, 'application/json', json($seed));
        $html = replaceScript($html, $schemaId, 'application/ld+json', json($schema));
        $boxPattern = '~(<div\b(?=[^>]*\bid="cmj-offer-box-' . preg_quote($id, '~') . '")[^>]*>).*?(</div>)~s';
        $html = preg_replace_callback($boxPattern, static fn(array $m): string => $m[1] . $box . $m[2], $html, -1, $count);
        if ($html === null || $count !== 1) throw new \RuntimeException('Invalid offer placeholder.');
        return ['status' => $live === null ? 503 : 200,
            'headers' => headers() + ($live === null ? ['Retry-After' => '60'] : []), 'body' => $html];
    } catch (\Throwable) { return failure(503); }
}
