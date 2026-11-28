<?php
/**
 * Plugin Name: Rankra Connector
 * Description: Signed REST bridge for Rankra SEO agent — SEO fields, schema, llms.txt, and safe drafts.
 * Version: 0.2.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Author: Rankra
 * License: GPL-2.0-or-later
 * Text Domain: rankra-connector
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

define('RANKRA_CONNECTOR_VERSION', '0.2.0');
define('RANKRA_CONNECTOR_PATH', plugin_dir_path(__FILE__));

require_once RANKRA_CONNECTOR_PATH . 'includes/Signing.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Allowlist.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/BuilderDetect.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Journal.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/SeoAdapterInterface.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/YoastAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/RankMathAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/AllInOneAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/FallbackAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/AdapterFactory.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Plugin/RestController.php';

use Rankra\Plugin\RestController;

function rankra_connector_secret(): string
{
    $secret = get_option('rankra_signing_secret', '');
    return is_string($secret) ? $secret : '';
}

add_action('rest_api_init', static function (): void {
    $secret = rankra_connector_secret();
    if ($secret === '') return;
    rankra_connector_ensure_nonce_table();
    $controller = new RestController($secret, null, 'rankra_connector_nonce_seen');
    $controller->register();
});
/** Output fallback title/meta when no SEO plugin is present. */
add_action('wp_head', static function (): void {
    if (is_singular()) {
        $title = get_post_meta(get_the_ID(), '_rankra_title', true);
        $desc = get_post_meta(get_the_ID(), '_rankra_metadesc', true);
        if ($title) {
            echo "\n<!-- Rankra fallback title -->\n";
        }
        if (is_string($desc) && $desc !== '') {
            printf('<meta name="description" content="%s" />' . "\n", esc_attr($desc));
        }
    }
    $schema = get_option('rankra_schema_jsonld');
    if (is_string($schema) && $schema !== '') {
        echo '<script type="application/ld+json">' . wp_kses_post($schema) . '</script>' . "\n";
    }
}, 20);

add_filter('robots_txt', static function (string $output, bool $public) {
    $extra = get_option('rankra_robots_extra');
    if (is_string($extra) && $extra !== '') {
        $output .= "\n" . trim($extra) . "\n";
    }
    return $output;
}, 10, 2);

add_action('init', static function (): void {
    add_rewrite_rule('^llms\.txt$', 'index.php?rankra_llms=1', 'top');
});
add_filter('query_vars', static function (array $vars) {
    $vars[] = 'rankra_llms';
    return $vars;
});
add_action('template_redirect', static function (): void {
    if (get_query_var('rankra_llms')) {
        $body = get_option('rankra_llms_txt', "User-agent: *\nAllow: /\n");
        header('Content-Type: text/plain; charset=utf-8');
        echo $body;
        exit;
    }
});

/** Lightweight AI bot request log (Phase 14 expands this). */
add_action('init', static function (): void {
    $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
    if ($ua === '' || !preg_match('/bot|crawler|gptbot|claude|perplexity/i', $ua)) {
        return;
    }
    $log = get_option('rankra_bot_log', []);
    if (!is_array($log)) {
        $log = [];
    }
    $log[] = ['t' => time(), 'ua' => substr($ua, 0, 200), 'path' => $_SERVER['REQUEST_URI'] ?? '/'];
    if (count($log) > 500) {
        $log = array_slice($log, -500);
    }
    update_option('rankra_bot_log', $log, false);
}, 1);

/** Create the replay table on activation and after plugin upgrades. */
function rankra_connector_ensure_nonce_table(): void
{
    if (get_option('rankra_nonce_schema') === RANKRA_CONNECTOR_VERSION) return;
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $table = $wpdb->prefix . 'rankra_nonces';
    $charset = $wpdb->get_charset_collate();
    dbDelta("CREATE TABLE {$table} (
        nonce_hash char(64) NOT NULL,
        expires_at bigint unsigned NOT NULL,
        PRIMARY KEY  (nonce_hash),
        KEY expires_at (expires_at)
    ) {$charset};");
    update_option('rankra_nonce_schema', RANKRA_CONNECTOR_VERSION, false);
}

function rankra_connector_nonce_seen(string $nonce): bool
{
    global $wpdb;
    $table = $wpdb->prefix . 'rankra_nonces';
    $hash = hash('sha256', $nonce);
    $wpdb->query($wpdb->prepare("DELETE FROM {$table} WHERE expires_at < %d", time()));
    $wpdb->query($wpdb->prepare("INSERT IGNORE INTO {$table} (nonce_hash, expires_at) VALUES (%s, %d)", $hash, time() + 600));
    return $wpdb->rows_affected !== 1;
}

function rankra_connector_activate(): void
{
    delete_option('rankra_nonce_schema');
    rankra_connector_ensure_nonce_table();
}
register_activation_hook(__FILE__, 'rankra_connector_activate');
add_action('admin_menu', static function (): void {
    add_options_page('Rankra Connector', 'Rankra Connector', 'manage_options', 'rankra-connector', 'rankra_connector_settings_page');
});

function rankra_connector_settings_page(): void
{
    if (!current_user_can('manage_options')) return;
    $connected = rankra_connector_secret() !== '' && get_option('rankra_site_id', '') !== '';
    $appUrl = esc_attr((string) get_option('rankra_app_url', 'https://rankra.com'));
    echo '<div class="wrap"><h1>Rankra Connector</h1>';
    echo '<form method="post" action="options.php">';
    settings_fields('rankra_connector');
    echo '<label for="rankra_app_url">Rankra app URL</label> <input class="regular-text" id="rankra_app_url" name="rankra_app_url" value="' . $appUrl . '" />';
    submit_button('Save app URL');
    echo '</form>';
    if ($connected) {
        echo '<p>Status: <strong>Connected</strong></p>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
        wp_nonce_field('rankra_disconnect');
        echo '<input type="hidden" name="action" value="rankra_disconnect" />';
        submit_button('Disconnect Rankra', 'delete');
        echo '</form>';
    } else {
        echo '<p>Status: <strong>Not connected</strong></p>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
        wp_nonce_field('rankra_connect');
        echo '<input type="hidden" name="action" value="rankra_connect" />';
        echo '<label for="rankra_pairing_code">One-time pairing code</label> <input class="regular-text" id="rankra_pairing_code" name="pairing_code" required autocomplete="one-time-code" />';
        submit_button('Connect to Rankra');
        echo '</form>';
    }
    echo '</div>';
}

add_action('admin_init', static function (): void {
    register_setting('rankra_connector', 'rankra_app_url', [
        'type' => 'string', 'sanitize_callback' => static function ($value): string {
            $url = esc_url_raw((string) $value, ['https']);
            return rtrim($url, '/');
        }, 'default' => 'https://rankra.com',
    ]);
});

add_action('admin_post_rankra_connect', static function (): void {
    if (!current_user_can('manage_options')) wp_die('Forbidden', '', ['response' => 403]);
    check_admin_referer('rankra_connect');
    $code = strtoupper(sanitize_text_field(wp_unslash($_POST['pairing_code'] ?? '')));
    $appUrl = rtrim((string) get_option('rankra_app_url', 'https://rankra.com'), '/');
    if ($code === '' || wp_parse_url($appUrl, PHP_URL_SCHEME) !== 'https') {
        wp_die('Enter a valid pairing code and HTTPS app URL.', '', ['response' => 400]);
    }
    $key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_RSA, 'private_key_bits' => 2048]);
    if (!$key || !openssl_pkey_export($key, $privateKey)) wp_die('Could not prepare a secure pairing key.', '', ['response' => 500]);
    $details = openssl_pkey_get_details($key);
    $publicKey = is_array($details) ? ($details['key'] ?? '') : '';
    $response = wp_remote_post($appUrl . '/api/onboarding/pair', [
        'timeout' => 20,
        'headers' => ['content-type' => 'application/json'],
        'body' => wp_json_encode(['code' => $code, 'site_url' => home_url('/'), 'public_key' => $publicKey]),
    ]);
    if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) {
        wp_die('Pairing failed. Check the code, app URL, and that the code has not expired.', '', ['response' => 400]);
    }
    $payload = json_decode(wp_remote_retrieve_body($response), true);
    if (!is_array($payload) || empty($payload['site_id']) || empty($payload['encrypted_secret']) || empty($payload['site_url'])
        || wp_parse_url((string) $payload['site_url'], PHP_URL_HOST) !== wp_parse_url(home_url('/'), PHP_URL_HOST)) {
        wp_die('Rankra returned an invalid pairing response.', '', ['response' => 502]);
    }
    $encrypted = base64_decode((string) $payload['encrypted_secret'], true);
    if ($encrypted === false || !openssl_private_decrypt($encrypted, $secret, $privateKey, OPENSSL_PKCS1_OAEP_PADDING) || strlen($secret) < 32) {
        wp_die('Could not verify the encrypted pairing response.', '', ['response' => 502]);
    }
    update_option('rankra_signing_secret', $secret, false);
    update_option('rankra_site_id', sanitize_text_field((string) $payload['site_id']), false);
    wp_safe_redirect(admin_url('options-general.php?page=rankra-connector&connected=1'));
    exit;
});

add_action('admin_post_rankra_disconnect', static function (): void {
    if (!current_user_can('manage_options')) wp_die('Forbidden', '', ['response' => 403]);
    check_admin_referer('rankra_disconnect');
    $secret = rankra_connector_secret();
    $siteId = (string) get_option('rankra_site_id', '');
    $appUrl = rtrim((string) get_option('rankra_app_url', 'https://rankra.com'), '/');
    if ($secret !== '' && $siteId !== '') {
        $path = '/api/onboarding/disconnect';
        $body = wp_json_encode(['site_id' => $siteId]);
        $timestamp = time();
        $nonce = bin2hex(random_bytes(16));
        $signature = \Rankra\Signing::sign($secret, $timestamp, $nonce, 'POST', $path, $body);
        $response = wp_remote_post($appUrl . $path, ['timeout' => 20, 'headers' => [
            'content-type' => 'application/json', 'x-rankra-timestamp' => (string) $timestamp,
            'x-rankra-nonce' => $nonce, 'x-rankra-signature' => $signature,
        ], 'body' => $body]);
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) {
            wp_die('Rankra did not confirm disconnect. The local connection is still active.', '', ['response' => 502]);
        }
    }
    delete_option('rankra_signing_secret');
    delete_option('rankra_site_id');
    wp_safe_redirect(admin_url('options-general.php?page=rankra-connector&disconnected=1'));
    exit;
});
