# Shopify Admin API — gaps & field mapping (Phase 8)

Rankra implements via hosted **Shopify app** (`connectors/shopify/rankra-app`) using Admin GraphQL. This doc records exact write surfaces and gaps before workarounds.

## Supported in Phase 8 bridge (tests + fake admin)

| Resource | SEO title / description | Notes |
|----------|-------------------------|--------|
| Product | `productUpdate` → `seo { title, description }` | Also `global.title_tag` / `description_tag` metafields |
| Collection | `collectionUpdate` → `seo` | Same pattern as products |
| Page | `pageUpdate` + SEO metafields | Draft via unpublished page |
| Blog article | `articleUpdate` | Title, summary/body |
| Image alt | Media / image update on product | Requires product context |
| Redirect | `urlRedirectCreate` | **APPROVAL** tier — created as draft in bridge |

## Gaps (report mode / theme extension — do not fake)

| Need | Limit | Rankra behavior |
|------|-------|-----------------|
| JSON-LD sitewide | No safe theme file write via Admin API | `set_schema` → **skipped**; use **theme app extension** embed |
| `robots.txt` | No storefront robots.txt API | `set_robots` → **skipped**; per-resource `seo.hidden` metafield only |
| `llms.txt` | Not native | **skipped**; app proxy + theme embed in a later phase |
| Checkout / theme liquid | Out of scope | Never direct-edit theme assets |

## OAuth scopes

`read_products`, `write_products`, `read_content`, `write_content`, `read_online_store_navigation`, `write_online_store_navigation`.

Pairing stores offline token + per-shop signing secret in Supabase `site_connections` (same model as WordPress).

## References

- [Optimize storefront SEO](https://shopify.dev/docs/apps/build/marketing/optimize-storefront-seo)
- [productUpdate](https://shopify.dev/docs/api/admin-graphql/latest/mutations/productUpdate)
