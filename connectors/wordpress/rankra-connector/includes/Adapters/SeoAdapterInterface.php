<?php
declare(strict_types=1);

namespace Rankra\Adapters;

interface SeoAdapterInterface
{
    public function name(): string;

    /** @return array{title?:string,metaDescription?:string,canonical?:string,robots?:string} */
    public function read(int $postId, array $meta): array;

    /** @param array{title?:string,metaDescription?:string,canonical?:string,robots?:string} $fields */
    public function write(int $postId, array $fields, array &$meta): void;
}
