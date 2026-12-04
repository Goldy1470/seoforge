<?php
declare(strict_types=1);

namespace Rankra\Adapters;

final class FallbackAdapter implements SeoAdapterInterface
{
    public function name(): string
    {
        return 'fallback';
    }

    public function read(int $postId, array $meta): array
    {
        return [
            'title' => $meta['_rankra_title'] ?? null,
            'metaDescription' => $meta['_rankra_metadesc'] ?? null,
        ];
    }

    public function write(int $postId, array $fields, array &$meta): void
    {
        if (isset($fields['title'])) {
            $meta['_rankra_title'] = $fields['title'];
        }
        if (isset($fields['metaDescription'])) {
            $meta['_rankra_metadesc'] = $fields['metaDescription'];
        }
    }
}
