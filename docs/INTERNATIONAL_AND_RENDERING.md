# International SEO and rendered DOM evidence

## International SEO

The technical audit now uses pycountry's ISO registries for language, script and region
validation. It supports case-insensitive tags and x-default. It detects conflicting
destinations for one code, missing self-references, observed missing return links,
HTTP errors, robots blocks, redirected targets, noindex and non-self canonical targets.
Unobserved pages and unavailable registries are incomplete coverage, not successful checks.
Missing x-default is not treated as an error. These diagnostics inspect declarations;
they do not determine Google-selected canonicals or whether Google accepts the cluster.

Install updated project dependencies with `pip install -e .` to obtain the ISO registry.
Development validation used a task-local dependency directory without replacing system Python.

## Rendered DOM comparisons

```powershell
python -m seoforge.cli render-readiness
python -m seoforge.cli dom-compare https://example.com/ raw.html rendered.html --browser chromium --captured-at 2026-10-29T10:00:00Z
```

The comparison imports UTF-8 snapshots (10 MiB each maximum). It compares title,
description, canonical, indexing directives, separate headings, word count, viewport,
hreflang, pagination, discovered links and schema types. JSON/CSV exports preserve
hashes and user-supplied capture metadata. No scripts are executed. Imported capture
metadata is not independently verified, and DOM changes are not ranking outcomes.

## Automatic rendering gate

The inspected local interpreter is Python 3.13.2, 32-bit, with no Playwright installed.
Current Playwright Windows packages target x86-64/ARM64. Automatic rendering is not enabled.
Use a supported 64-bit browser worker before implementing and certifying the crawl path.

Production browser workers need network-level egress controls in addition to browser
request interception: public HTTP(S) targets only, blocked internal/link-local/metadata
destinations, redirect/DNS revalidation, bounded requests/time/body sizes, disabled service
workers and controlled WebSocket access. Route interception alone is not a network sandbox.
Require fixture rendering, blocked-network tests, and a real same-scope Northwind run.

## Sources

- https://developers.google.com/search/docs/specialty/international/localized-versions
- https://playwright.dev/python/docs/api/class-browsercontext
- https://pypi.org/project/playwright/

## Verification — 2026-10-29

Full offline suite: 578 passed, with the task-local ISO registry on PYTHONPATH. International and snapshot comparison fixtures passed. Original-hop headers are now recorded separately from terminal headers. The actual rendering-readiness command reports unsupported_python_architecture for the installed 32-bit Windows interpreter; no browser launch or automatic rendered crawl was claimed.

