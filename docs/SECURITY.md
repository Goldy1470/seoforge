# SECURITY.md — Phase 16
Placeholder. Phase 0: no production deploy.

## WordPress (Phase 4)
- HMAC-SHA256 over timestamp, nonce, method, path, body hash; 5-minute skew; nonce replay cache.
- Fixed REST allowlist; no arbitrary WP APIs.
- Body edits blocked when Elementor/Divi/SO builder meta is present.

## Shopify (Phase 8)
- Same HMAC invoke contract as WordPress; fixed allowlist; offline tokens only on app host.
- No theme liquid or checkout modification.

## Webflow (Phase 9)
- HMAC invoke allowlist; OAuth tokens on app host only.

## Wix (Phase 10)
- HMAC invoke allowlist; OAuth tokens on app host.

## GitHub (Phase 11)
- No direct default-branch push; signed invoke allowlist.
