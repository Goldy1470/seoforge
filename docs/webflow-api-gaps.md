# Webflow Data API — gaps & field mapping (Phase 9)

## Implemented in bridge (fake + mapping)

| Surface | API | Rankra op |
|---------|-----|-----------|
| Page SEO + Open Graph | `PUT /v2/pages/{page_id}` | `set_seo` (set `openGraph.*Copied` false when overriding OG) |
| CMS item SEO | `PATCH /v2/collections/{id}/items/{item_id}` | `set_seo` on item id |
| Asset alt text | `PATCH /v2/assets/{asset_id}` | `set_alt` |
| JSON-LD | `PUT /v2/pages/{page_id}/custom_code` | `set_schema` (inline script block) |
| Draft pages | `draft: true` on create/update | `create_draft` |
| Publish | `POST /v2/sites/{site_id}/publish` | `publish_approved` (site-wide — gate with approvals) |

## Gaps / limits

| Need | Limit | Behavior |
|------|-------|----------|
| `robots.txt` | No robots.txt write in Data API | `set_robots` → **skipped** |
| `llms.txt` | Not native | **skipped**; custom code or report mode |
| Redirects | Plan-dependent 301 APIs | `set_redirect` → **draft** + APPROVAL |
| Per-page publish | Publish is site/collection scoped | document in weekly report; batch publish only after approval queue empty |

## OAuth scopes

`pages:read`, `pages:write`, `cms:read`, `cms:write`, `sites:read`, `sites:write`.

Pairing: store Webflow site id + signing secret in Supabase `site_connections` (same as WordPress/Shopify).

## References

- [Update page settings](https://developers.webflow.com/data/reference/pages-and-components/pages/update-page-settings)
- [Custom code on page](https://developers.webflow.com/data/reference/custom-code/custom-code-pages/upsert-custom-code)
