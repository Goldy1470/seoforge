# Local WordPress end-to-end run

The WordPress E2E uses an isolated Docker WordPress environment with Yoast SEO,
the checked-in Rankra connector, and six seeded pages. It creates a temporary
organization, site, connector row, agent run, and change log in **local**
Supabase. A deterministic fake planner drives the actual weekly-cycle code, so
the run makes no Anthropic, Composio, Google, email, or customer-site calls.

Prerequisites: Docker Desktop running, Node.js/npm, and the Supabase CLI. From
the repository root, start and migrate only the local Supabase stack:

```powershell
npx supabase start
npx supabase migration up
npm --prefix app run e2e:wordpress
```

The command is intentionally separate from the normal app test and CI scripts.
It starts `.wp-env.json` through `@wordpress/env`, installs the latest stable
WordPress core, the connector, and Yoast SEO, then seeds six pages with
incomplete SEO metadata, a missing image alt value, no JSON-LD, and a GPTBot
robots block. The fixture signing key is local-only and must never be reused
outside this environment.

The runner overrides the Windows account display name only for the spawned
wp-env process. This keeps wp-env's Linux CLI image build working when the
Windows account name contains spaces.

The script creates its test organization/site through the local Supabase API,
pairs the local connector using that fixture key, and runs the weekly agent
cycle with writes enabled. It checks a real meta description update, generated
schema, image alt text, a new-page proposal saved only as a WordPress draft,
four scoped change-log rows, replay of the same idempotency key, and an undo
that restores the old meta description. It prints a `[e2e] PASS` line only when
all checks succeed. A failed prerequisite or assertion prints `[e2e] FAILED`
with a concise diagnostic. Run it again to get a fresh organization and site;
each individual cycle also replays its run key to check idempotency.

To stop WordPress afterward:

```powershell
npx @wordpress/env stop
```
