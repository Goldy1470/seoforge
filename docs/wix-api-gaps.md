# Wix API — supported writes & gaps (Phase 10)

Rankra only implements operations confirmed in Wix's **Item SEO Tags** API. Everything else returns **skipped** + report-mode instructions.

## Supported (Phase 10 bridge)

| Item type | API | Fields |
|-----------|-----|--------|
| `STATIC_PAGE` | `setItemSeoTags` | title, meta description, robots meta, structured data (send **full** tag list) |
| `BLOG_POST` | same | title, description |
| `PRODUCT` | same | title, description (live immediately — no draft split) |
| Product image alt | Stores/media (site-specific) | `set_alt` — verify per catalog in production |

**Important:** `setItemSeoTags` **replaces** the entire `tags` array. Rankra must read → merge → write in the hosted app.

**Static pages:** pass `publish: true` only after approval to update the live revision.

## Not supported → report mode

| Need | Gap |
|------|-----|
| `llms.txt` | No API | `set_llms` skipped |
| 301 redirects | No stable public redirect API documented | `set_redirect` skipped |
| Sitewide `robots.txt` | Use per-item `robots` meta only | partial |

## References

- [Manage SEO tags skill](https://dev.wix.com/docs/api-reference/business-management/seo/skills/manage-a-wix-site-s-seo-tags.md)
- [SetItemSeoTags](https://dev.wix.com/docs/api-reference/business-management/seo/item-seo-tags-v1/set-item-seo-tags)
