<?php
declare(strict_types=1);

namespace Rankra\Tests;

use PHPUnit\Framework\TestCase;
use Rankra\Journal;

final class JournalTest extends TestCase
{
    public function testRevert(): void
    {
        $j = new Journal();
        $j->record('c1', ['title' => 'A'], ['title' => 'B']);
        $this->assertSame(['title' => 'A'], $j->revert('c1'));
        $this->assertFalse($j->has('c1'));
    }
}
