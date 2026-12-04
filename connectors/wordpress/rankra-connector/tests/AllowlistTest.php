<?php
declare(strict_types=1);

namespace Rankra\Tests;

use PHPUnit\Framework\TestCase;
use Rankra\Allowlist;

final class AllowlistTest extends TestCase
{
    public function testKnownOps(): void
    {
        $this->assertTrue(Allowlist::isAllowed('set_seo'));
        $this->assertFalse(Allowlist::isAllowed('eval'));
    }
}
