This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Email delivery

Set `RESEND_API_KEY` and `EMAIL_FROM` to enable Resend delivery. `EMAIL_FROM` must use a sender domain verified in Resend. Set `EMAIL_ACTION_TOKEN_SECRET` to a random server-only signing secret for approval links, and `NEXT_PUBLIC_APP_URL` to the app's public base URL. Set `TRIGGER_SECRET_KEY` to a Trigger.dev API key to enable manual runs and approval waits. Email sending stays disabled when any required mail setting is missing.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## WordPress onboarding

Set `NEXT_PUBLIC_APP_URL` to the public HTTPS URL of this app. To show the Search Console OAuth link, configure `COMPOSIO_API_KEY` and `COMPOSIO_GSC_AUTH_CONFIG_ID`; the connect link is created server-side with the Clerk organization ID as the Composio user ID. Without those values, owners can continue and enable report mode later.

The onboarding page links to `public/rankra-connector.zip`. Rebuild that installable archive after plugin edits with `scripts/package-wordpress-plugin.ps1`. Apply the newest SQL migration before enabling pairing; it creates the one-use code, replay nonce, and Vault RPC tables/functions.
