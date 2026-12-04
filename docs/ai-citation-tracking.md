# AI citation tracking (Phase 13)

## Sources
1. **Google AI Overviews** — `data.aiOverviewCitations` (treg/SerpApi shape via `DataProvider`).
2. **API answer checks** — Anthropic + official web search in production; **fake in CI**.

## Parsed signals
- Own-domain citations (host + subdomains)
- First-mention position
- Competitor domains
- Per-platform weekly rollups → **opportunities** when own domain missing

## Limits
Plan field `ai_citation_checks_per_month`; costs recorded as `costMicro` on each check row (maps to `ai_citation_checks` + `provider_costs` in production).

## UI
`/citations` with disclaimer banner. Never scrape ChatGPT/Claude consumer UIs.
