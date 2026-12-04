<?php
declare(strict_types=1);

namespace Rankra\Tests;

use PHPUnit\Framework\TestCase;
use Rankra\Adapters\AdapterFactory;
use Rankra\Adapters\YoastAdapter;

final class AdapterTest extends TestCase
{
    public function testDetectsYoast(): void
    {
        $a = AdapterFactory::detect(['_yoast_wpseo_title' => 'T']);
        $this->assertSame('yoast', $a->name());
    }

    public function testYoastWrite(): void
    {
        $meta = [];
        (new YoastAdapter())->write(1, ['title' => 'Hello', 'metaDescription' => 'Desc'], $meta);
        $this->assertSame('Hello', $meta['_yoast_wpseo_title']);
        $this->assertSame('Desc', $meta['_yoast_wpseo_metadesc']);
    }
}
