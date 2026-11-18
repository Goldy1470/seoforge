<?php
// Local-only fixture. Never use this signing key outside wp-env.
$secret = 'rankra-local-e2e-secret-only-not-production';
update_option('rankra_signing_secret', $secret, false);
update_option('rankra_site_id', 'local-e2e-site', false);
update_option('rankra_robots_extra', "User-agent: GPTBot\nDisallow: /", false);
update_option('rankra_schema_jsonld', '', false);
update_option('blog_public', '1');
update_option('permalink_structure', '/%postname%/');
flush_rewrite_rules(false);

// Keep repeated local E2E runs isolated from drafts left by earlier attempts.
$oldDrafts = get_posts([
    'post_type' => 'page',
    'post_status' => 'draft',
    'title' => 'Create a local SEO guide',
    'numberposts' => -1,
]);
foreach ($oldDrafts as $oldDraft) wp_delete_post($oldDraft->ID, true);

$pages = [];
for ($index = 1; $index <= 6; $index++) {
    $slug = 'rankra-e2e-page-' . $index;
    $existing = get_page_by_path($slug, OBJECT, 'page');
    $postId = wp_insert_post([
        'ID' => $existing ? $existing->ID : 0,
        'post_type' => 'page',
        'post_status' => 'publish',
        'post_name' => $slug,
        'post_title' => $index === 2 ? 'Duplicate E2E title' : 'WordPress E2E service page ' . $index,
        'post_content' => '<h1>Local search optimization</h1><p>This page explains practical local search improvements for small businesses and their customers.</p>' . ($index === 3 ? '<img src="https://example.org/fixture.jpg" />' : ''),
    ], true);
    if (is_wp_error($postId)) throw new RuntimeException($postId->get_error_message());
    delete_post_meta($postId, '_yoast_wpseo_metadesc');
    update_post_meta($postId, '_yoast_wpseo_title', $index === 2 ? 'Duplicate E2E title' : '');
    if ($index === 1) update_post_meta($postId, '_yoast_wpseo_metadesc', 'Existing description to restore after undo.');
    $pages[] = ['id' => (int) $postId, 'url' => get_permalink($postId)];
}
$attachmentId = wp_insert_attachment([
    'post_mime_type' => 'image/jpeg', 'post_title' => 'Rankra E2E image', 'post_status' => 'inherit',
], false, $pages[0]['id'], true);
if (is_wp_error($attachmentId)) throw new RuntimeException($attachmentId->get_error_message());
update_post_meta($attachmentId, '_wp_attachment_image_alt', '');
echo wp_json_encode(['secret' => $secret, 'pages' => $pages, 'attachmentId' => (int) $attachmentId]);
