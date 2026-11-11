# Rankra agent refactor decisions

The product keeps traditional SEO and AI Search. This log tracks structural
work under the untangle-codebase skill.

## Give Search Console one transport and cache owner

Implemented in gsc.py and scheduler.py.

- Monitoring duplicated Search Console request assembly and reached into private token helpers.
- The cache had timestamps without property provenance, so changing site configuration could reuse another property's rows.
- A successful query with zero rows caused repeated refreshes.
- Monitoring and outcomes now share gsc.query. The cache records its property,
  site and refresh time, including empty observations.
- Migration 13 clears historical cache observations whose provenance cannot be recovered.
  Search Console refreshes them using the configured property.

## Give each execution an explicit site binding

Pending.

- GSC property, token path, GitHub repository, export path and Composio connection
  currently get their identity from separate settings.
- Operator delivery selects its own Composio account.
- Customer execution and delivery stay gated until all those destinations
  can be resolved from a verified site binding.

## Give manual, scheduled and deployment triggers one run owner

Partially implemented.

- Console and scheduled agent runs use the crawl-and-audit entry point.
- The deployment webhook still starts an in-process thread, swallows crawl
  failures and runs the agent separately.
- Replace that path with a durable job referencing a site and execution ID.
- The Hatchet adapter should own scheduling, retries and worker concurrency.
  Rankra should own approval state and resumable delivery receipts.

## Keep AI Search observations separate from readiness checks

Implemented dashboard view at /console/ai-search.

- Recorded answer samples show mentions and citations independently.
- Readiness reports show the site and observation time.
- Imported answer samples remain workspace records until collection
  provenance and site attribution are persisted for each answer.
- Automated consumer-platform sampling still needs a selected provider
  and repeated, dated observations.

## Validate the workflow in a real browser

Kane CLI 0.10.3 is available through npx.
The default Kane profile requires TestMu sign-in before a browser run.
Offline tests cover the AI Search evidence view, approvals and cache boundaries.
