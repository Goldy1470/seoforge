<?php
/**
 * Plugin Name: Rankra Connector
 * Description: Signed REST bridge for Rankra SEO agent — SEO fields, schema, llms.txt, and safe drafts.
 * Version: 0.1.0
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

define('RANKRA_CONNECTOR_VERSION', '0.1.0');
define('RANKRA_CONNECTOR_PATH', plugin_dir_path(__FILE__));

require_once RANKRA_CONNECTOR_PATH . 'includes/Signing.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Allowlist.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/BuilderDetect.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Journal.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/AdapterInterface.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/YoastAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/RankMathAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/AllInOneAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/FallbackAdapter.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Adapters/AdapterFactory.php';
require_once RANKRA_CONNECTOR_PATH . 'includes/Plugin/RestController.php';

use Rankra\Plugin\RestController;

function rankra_connector_secret(): string
{
    $secret = get_option('rankra_signing_secret');
    if (!is_string($secret) || $secret === '') {
        $secret = wp_generate_password(64, true, true);
        update_option('rankra_signing_secret', $secret, false);
    }
    return $secret;
}

add_action('rest_api_init', static function (): void {
    $controller = new RestController(rankra_connector_secret());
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
