<?php
declare(strict_types=1);

namespace Rankra;

/** Refuse body rewrites on builder-controlled posts. */
final class BuilderDetect
{
    /**
     * @param array<string, mixed> $meta flat meta key => value
     */
    public static function usesPageBuilder(array $meta): bool
    {
        $keys = array_change_key_case($meta, CASE_LOWER);
        if (!empty($keys['_elementor_edit_mode']) || !empty($keys['_elementor_data'])) {
            return true;
        }
        if (!empty($keys['_et_pb_use_builder']) || !empty($keys['_et_pb_old_content'])) {
            return true;
        }
        if (!empty($keys['siteorigin_page_builder'])) {
            return true;
        }
        return false;
    }
}
