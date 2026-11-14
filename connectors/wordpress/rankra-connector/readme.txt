=== Rankra Connector ===
Contributors: rankra
Tags: seo, automation, schema
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv2 or later

Connects your WordPress site to Rankra (hosted AI SEO agent). Applies SEO changes through a signed REST API — no WordPress password is shared.

== Description ==

This plugin exposes a fixed allowlist of SEO operations (titles, meta descriptions, schema, robots rules, llms.txt, alt text, drafts). Requests must be HMAC-signed with a site-specific secret generated during pairing.

Data is sent to Rankra's cloud service when you connect a site. See Rankra Terms and Privacy on rankra.app.

== Installation ==

1. Upload the plugin or install from zip.
2. Activate Rankra Connector.
3. In Rankra, enter your site URL and complete pairing.

== Frequently Asked Questions ==

= Does Rankra store my WordPress password? =

No. Authentication uses a per-site signing secret exchanged during pairing.

== Changelog ==

= 0.1.0 =
* Initial connector: signed REST, Yoast/Rank Math/AIOSEO adapters, change journal, llms.txt route.
