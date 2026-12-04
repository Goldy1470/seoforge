# Rankra Shopify app (Phase 8)

Hosted Shopify app exposing signed `POST /api/rankra/invoke` (same contract as WordPress `rankra/v1/invoke`).

## Dev

```bash
cd connectors/shopify/rankra-app
npm install
npm test
```

Production deploy (Fly/Vercel/Shopify CLI) wires OAuth, session storage, and live Admin GraphQL — **not called in CI**.

See `docs/shopify-api-gaps.md` for platform limits.
