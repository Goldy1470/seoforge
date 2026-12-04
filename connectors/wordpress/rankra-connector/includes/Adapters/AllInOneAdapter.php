<?php
declare(strict_types=1);

namespace Rankra\Adapters;

final class AllInOneAdapter implements SeoAdapterInterface
{
    public function name(): string
    {
        return 'aioseo';
    }

    public function read(int $postId, array $meta): array
    {
        $blob = isset($meta['_aioseo_title']) ? $meta : [];
        return [
            'title' => $blob['_aioseo_title'] ?? ($meta['_aioseo_description'] ?? null),
            'metaDescription' => $meta['_aioseo_description'] ?? null,
        ];
    }

    public function write(int $postId, array $fields, array &$meta): void
    {
        if (isset($fields['title'])) {
            $meta['_aioseo_title'] = $fields['title'];
        }
        if (isset($fields['metaDescription'])) {
            $meta['_aioseo_description'] = $fields['metaDescription'];
        }
    }
}
