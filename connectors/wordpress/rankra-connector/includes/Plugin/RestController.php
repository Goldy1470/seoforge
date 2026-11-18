<?php
declare(strict_types=1);

namespace Rankra\Plugin;

use Rankra\Allowlist;
use Rankra\Journal;
use Rankra\Signing;
use Rankra\Adapters\AdapterFactory;
use Rankra\BuilderDetect;
use WP_REST_Request;
use WP_REST_Server;

final class RestController
{
    private string $secret;
    private Journal $journal;
    /** @var callable(string):bool */
    private $nonceSeen;
    private static array $usedNonces = [];

    public function __construct(string $secret, ?Journal $journal = null, ?callable $nonceSeen = null)
    {
        $this->secret = $secret;
        $this->journal = $journal ?? new Journal();
        $this->nonceSeen = $nonceSeen ?? static function (string $nonce): bool {
            if (!function_exists('rankra_connector_nonce_seen')) {
                return true;
            }
            return \rankra_connector_nonce_seen($nonce);
        };
    }

    public function register(): void
    {
        register_rest_route('rankra/v1', '/invoke', [
            'methods' => WP_REST_Server::CREATABLE,
            'callback' => [$this, 'handle'],
            'permission_callback' => '__return_true',
        ]);
    }

    public function handle(WP_REST_Request $request)
    {
        $ts = (int) $request->get_header('x-rankra-timestamp');
        $nonce = (string) $request->get_header('x-rankra-nonce');
        $sig = (string) $request->get_header('x-rankra-signature');
        $body = $request->get_body() ?? '';
        $path = '/wp-json/rankra/v1/invoke';
        if (!Signing::verify($this->secret, $ts, $nonce, 'POST', $path, $body, $sig)) {
            return new \WP_Error('rankra_auth', 'Invalid signature', ['status' => 401]);
        }
        if (($this->nonceSeen)($nonce)) {
            return new \WP_Error('rankra_replay', 'Replay detected', ['status' => 403]);
        }
        $payload = json_decode($body, true);
        if (!is_array($payload) || empty($payload['operation'])) {
            return new \WP_Error('rankra_bad_request', 'Missing operation', ['status' => 400]);
        }
        $op = (string) $payload['operation'];
        if (!Allowlist::isAllowed($op)) {
            return new \WP_Error('rankra_forbidden', 'Operation not allowed', ['status' => 403]);
        }
        return $this->dispatch($op, $payload);
    }

    private function dispatch(string $op, array $payload)
    {
        switch ($op) {
            case 'health':
                return ['ok' => true, 'version' => RANKRA_CONNECTOR_VERSION];
            case 'detect':
                return ['platform' => 'wordpress', 'adapters' => AdapterFactory::detect($payload['meta'] ?? [])->name()];
            case 'get_seo':
                $postId = $this->resolvePostId($payload);
                if (!$postId || !get_post($postId)) return new \WP_Error('rankra_not_found', 'Unknown page', ['status' => 404]);
                $rawMeta = get_post_meta($postId);
                $meta = array_map(static fn ($values) => is_array($values) ? ($values[0] ?? '') : $values, $rawMeta);
                $fields = AdapterFactory::detect($meta)->read($postId, $meta);
                $fields['schemaJsonLd'] = (string) get_post_meta($postId, '_rankra_schema_jsonld', true);
                return ['fields' => $fields];
            case 'set_seo':
                $postId = $this->resolvePostId($payload);
                $fields = is_array($payload['fields'] ?? null) ? $payload['fields'] : [];
                if (!$postId || !get_post($postId) || !$fields || array_diff(array_keys($fields), ['title', 'metaDescription', 'canonical', 'robots'])) {
                    return new \WP_Error('rankra_bad_request', 'Invalid page or SEO fields', ['status' => 400]);
                }
                $rawMeta = get_post_meta($postId);
                $meta = array_map(static fn ($values) => is_array($values) ? ($values[0] ?? '') : $values, $rawMeta);
                $adapter = AdapterFactory::detect($meta);
                $before = $adapter->read($postId, $meta);
                $adapter->write($postId, $fields, $meta);
                foreach ($fields as $field => $value) {
                    $key = ['title' => '_yoast_wpseo_title', 'metaDescription' => '_yoast_wpseo_metadesc', 'canonical' => '_yoast_wpseo_canonical', 'robots' => '_rankra_robots'][$field];
                    if ($field === 'robots') update_post_meta($postId, '_yoast_wpseo_meta-robots-noindex', $value === 'noindex' ? '1' : '0');
                    else update_post_meta($postId, $key, sanitize_text_field((string) $value));
                }
                return ['changeId' => $this->recordChange('seo_' . $postId, $postId, $before, $fields), 'status' => 'applied'];
            case 'set_schema':
                $jsonLd = (string) ($payload['jsonLd'] ?? '');
                json_decode($jsonLd, true);
                if ($jsonLd === '' || json_last_error() !== JSON_ERROR_NONE) return new \WP_Error('rankra_bad_request', 'Invalid JSON-LD', ['status' => 400]);
                $before = (string) get_option('rankra_schema_jsonld', '');
                update_option('rankra_schema_jsonld', wp_kses_post($jsonLd), false);
                return ['changeId' => $this->recordChange('schema', 0, ['schemaJsonLd' => $before], ['schemaJsonLd' => $jsonLd]), 'status' => 'applied'];
            case 'set_alt':
                $imageId = absint($payload['imageId'] ?? 0);
                if (!$imageId || get_post_type($imageId) !== 'attachment') return new \WP_Error('rankra_not_found', 'Unknown image', ['status' => 404]);
                $before = (string) get_post_meta($imageId, '_wp_attachment_image_alt', true);
                $alt = sanitize_text_field((string) ($payload['alt'] ?? ''));
                update_post_meta($imageId, '_wp_attachment_image_alt', $alt);
                return ['changeId' => $this->recordChange('alt_' . $imageId, $imageId, ['altText' => $before], ['altText' => $alt]), 'status' => 'applied'];
            case 'create_draft':
                $ref = is_array($payload['ref'] ?? null) ? $payload['ref'] : [];
                $bodyText = sanitize_textarea_field((string) ($payload['body'] ?? ''));
                $draftId = wp_insert_post(['post_type' => 'page', 'post_status' => 'draft', 'post_title' => sanitize_text_field((string) ($ref['title'] ?? 'Rankra proposed page')), 'post_content' => $bodyText], true);
                if (is_wp_error($draftId)) return $draftId;
                return ['changeId' => 'draft_' . (int) $draftId, 'status' => 'draft'];
            case 'revert':
                $id = (string) ($payload['changeId'] ?? '');
                $before = get_option('rankra_journal_' . sanitize_key($id), false);
                if (!is_array($before)) {
                    return new \WP_Error('rankra_not_found', 'Unknown change', ['status' => 404]);
                }
                $postId = absint($before['postId'] ?? 0);
                foreach (($before['before'] ?? []) as $field => $value) {
                    if ($field === 'schemaJsonLd') update_option('rankra_schema_jsonld', (string) $value, false);
                    elseif ($field === 'altText') update_post_meta($postId, '_wp_attachment_image_alt', (string) $value);
                    else {
                        $key = ['title' => '_yoast_wpseo_title', 'metaDescription' => '_yoast_wpseo_metadesc', 'canonical' => '_yoast_wpseo_canonical', 'robots' => '_yoast_wpseo_meta-robots-noindex'][$field] ?? null;
                        if ($key) update_post_meta($postId, $key, $field === 'robots' ? ((string) $value === 'noindex' ? '1' : '0') : (string) $value);
                    }
                }
                delete_option('rankra_journal_' . sanitize_key($id));
                return ['changeId' => $id, 'status' => 'reverted', 'snapshot' => $before];
            default:
                return ['operation' => $op, 'status' => 'accepted'];
        }
    }

    private function recordChange(string $prefix, int $postId, array $before, array $after): string
    {
        $id = $prefix . '_' . wp_generate_uuid4();
        update_option('rankra_journal_' . sanitize_key($id), ['postId' => $postId, 'before' => $before, 'after' => $after], false);
        return $id;
    }

    private function resolvePostId(array $payload): int
    {
        $id = absint($payload['id'] ?? 0);
        if ($id && get_post($id)) return $id;
        $url = (string) ($payload['url'] ?? '');
        if ($url === '' || wp_parse_url($url, PHP_URL_HOST) !== wp_parse_url(home_url('/'), PHP_URL_HOST)) return 0;
        return absint(url_to_postid(esc_url_raw($url)));
    }
}
