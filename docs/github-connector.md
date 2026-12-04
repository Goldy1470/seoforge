# GitHub connector (Phase 11)

## Policy

- **Never push to the default branch** (`main` / `master`).
- All writes go to `rankra/*` branches → **pull request** with Rankra description + before/after diffs.
- **Revert** = revert/close the PR (not a force-push).

## Framework detection

From repo tree: Next.js, Astro, Hugo, Gatsby, plain HTML.

## Supported via PR

- Metadata / title patterns in source files
- `public/robots.txt`, `public/llms.txt`, JSON-LD sidecar files
- Redirects via framework config files (documented per stack in PR body)

## Production

GitHub App with `contents:write`, `pull_requests:write`. Octokit in hosted worker — not called in CI.
