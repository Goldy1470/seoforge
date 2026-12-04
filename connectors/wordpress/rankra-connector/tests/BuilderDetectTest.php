<?php
declare(strict_types=1);

namespace Rankra\Tests;

use PHPUnit\Framework\TestCase;
use Rankra\BuilderDetect;

final class BuilderDetectTest extends TestCase
{
    public function testElementorBlocked(): void
    {
        $this->assertTrue(BuilderDetect::usesPageBuilder(['_elementor_edit_mode' => 'builder']));
    }

    public function testClassicOk(): void
    {
        $this->assertFalse(BuilderDetect::usesPageBuilder([]));
    }
}
