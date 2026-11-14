<?php
declare(strict_types=1);

namespace Rankra;

/** HMAC request signing — shared with Rankra app client. */
final class Signing
{
    private const MAX_SKEW_SECONDS = 300;

    public static function payload(int $timestamp, string $nonce, string $method, string $path, string $body): string
    {
        $bodyHash = hash('sha256', $body);
        return implode("\n", [(string) $timestamp, $nonce, strtoupper($method), $path, $bodyHash]);
    }

    public static function sign(string $secret, int $timestamp, string $nonce, string $method, string $path, string $body): string
    {
        return hash_hmac('sha256', self::payload($timestamp, $nonce, $method, $path, $body), $secret);
    }

    public static function verify(
        string $secret,
        int $timestamp,
        string $nonce,
        string $method,
        string $path,
        string $body,
        string $signature,
        ?int $now = null,
    ): bool {
        $now = $now ?? time();
        if (abs($now - $timestamp) > self::MAX_SKEW_SECONDS) {
            return false;
        }
        if ($nonce === '' || strlen($nonce) > 128) {
            return false;
        }
        $expected = self::sign($secret, $timestamp, $nonce, $method, $path, $body);
        return hash_equals($expected, strtolower($signature));
    }
}
