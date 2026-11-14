<?php
declare(strict_types=1);

namespace Rankra\Adapters;

final class YoastAdapter implements SeoAdapterInterface
{
    public function name(): string
    {
        return 'yoast';
    }

    public function read(int $postId, array $meta): array
    {
        return [
            'title' => $meta['_yoast_wpseo_title'] ?? null,
            'metaDescription' => $meta['_yoast_wpseo_metadesc'] ?? null,
            'canonical' => $meta['_yoast_wpseo_canonical'] ?? null,
            'robots' => !empty($meta['_yoast_wpseo_meta-robots-noindex']) ? 'noindex' : '',
        ];
    }

    public function write(int $postId, array $fields, array &$meta): void
    {
        if (isset($fields['title'])) {
            $meta['_yoast_wpseo_title'] = $fields['title'];
        }
        if (isset($fields['metaDescription'])) {
            $meta['_yoast_wpseo_metadesc'] = $fields['metaDescription'];
        }
        if (isset($fields['canonical'])) {
            $meta['_yoast_wpseo_canonical'] = $fields['canonical'];
        }
    }
}
