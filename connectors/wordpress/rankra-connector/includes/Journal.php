<?php
declare(strict_types=1);

namespace Rankra;

/** Local change journal for revert — file-backed for tests; WP option in production. */
final class Journal
{
    /** @var array<string, array{before:array<string,mixed>,after:array<string,mixed>}> */
    private array $entries = [];

    public function record(string $changeId, array $before, array $after): void
    {
        $this->entries[$changeId] = ['before' => $before, 'after' => $after];
    }

    public function revert(string $changeId): ?array
    {
        if (!isset($this->entries[$changeId])) {
            return null;
        }
        $before = $this->entries[$changeId]['before'];
        unset($this->entries[$changeId]);
        return $before;
    }

    public function has(string $changeId): bool
    {
        return isset($this->entries[$changeId]);
    }
}
