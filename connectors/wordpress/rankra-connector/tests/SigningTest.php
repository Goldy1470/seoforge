<?php
declare(strict_types=1);

namespace Rankra\Tests;

use PHPUnit\Framework\TestCase;
use Rankra\Signing;

final class SigningTest extends TestCase
{
    public function testRoundTrip(): void
    {
        $secret = 'test-secret';
        $body = '{"operation":"health"}';
        $sig = Signing::sign($secret, 1_700_000_000, 'nonce-abc', 'POST', '/wp-json/rankra/v1/invoke', $body);
        $this->assertTrue(Signing::verify($secret, 1_700_000_000, 'nonce-abc', 'POST', '/wp-json/rankra/v1/invoke', $body, $sig, 1_700_000_000));
    }

    public function testRejectsSkew(): void
    {
        $sig = Signing::sign('s', 1, 'n', 'POST', '/p', '');
        $this->assertFalse(Signing::verify('s', 1, 'n', 'POST', '/p', '', $sig, 10_000));
    }
}
