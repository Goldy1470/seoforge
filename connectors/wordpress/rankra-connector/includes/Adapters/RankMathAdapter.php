<?php
declare(strict_types=1);

namespace Rankra\Adapters;

final class RankMathAdapter implements SeoAdapterInterface
{
    public function name(): string
    {
        return 'rank_math';
    }

    public function read(int $postId, array $meta): array
    {
        return [
            'title' => $meta['rank_math_title'] ?? null,
            'metaDescription' => $meta['rank_math_description'] ?? null,
            'canonical' => $meta['rank_math_canonical_url'] ?? null,
        ];
    }

    public function write(int $postId, array $fields, array &$meta): void
    {
        if (isset($fields['title'])) {
            $meta['rank_math_title'] = $fields['title'];
        }
        if (isset($fields['metaDescription'])) {
            $meta['rank_math_description'] = $fields['metaDescription'];
        }
        if (isset($fields['canonical'])) {
            $meta['rank_math_canonical_url'] = $fields['canonical'];
        }
    }
}
