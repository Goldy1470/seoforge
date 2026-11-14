<?php
declare(strict_types=1);

namespace Rankra;

final class Allowlist
{
    /** Fixed allowlist — agent cannot call outside this set. */
  private const OPS = [
        'health',
        'detect',
        'list_content',
        'get_content',
        'get_seo',
        'set_seo',
        'set_alt',
        'set_schema',
        'set_robots',
        'set_llms',
        'create_draft',
        'publish_approved',
        'set_redirect',
        'revert',
        'disconnect',
    ];

    public static function all(): array
    {
        return self::OPS;
    }

    public static function isAllowed(string $operation): bool
    {
        return in_array($operation, self::OPS, true);
    }
}
