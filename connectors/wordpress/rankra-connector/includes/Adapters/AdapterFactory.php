<?php
declare(strict_types=1);

namespace Rankra\Adapters;

final class AdapterFactory
{
    public static function detect(array $meta): SeoAdapterInterface
    {
        $keys = array_change_key_case($meta, CASE_LOWER);
        if (isset($keys['_yoast_wpseo_title']) || isset($keys['_yoast_wpseo_metadesc'])) {
            return new YoastAdapter();
        }
        if (isset($keys['rank_math_title']) || isset($keys['rank_math_description'])) {
            return new RankMathAdapter();
        }
        if (isset($keys['_aioseo_title']) || isset($keys['_aioseo_description'])) {
            return new AllInOneAdapter();
        }
        return new FallbackAdapter();
    }
}
