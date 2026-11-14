import type { Platform } from "@/lib/core/platform/detect";

export type OnboardingDraft = {
  url: string;
  platform: Platform | null;
  autonomy: "approve_all" | "auto_low" | "auto_all_auto";
  protectedPaths: string;
  dryRun: boolean;
};

export const ONBOARDING_STEPS = [
  {
    id: "url",
    title: "Your site",
    description: "We detect CMS/platform from public signals (no password).",
    connectHint: (_p: Platform | null) => "",
  },
  {
    id: "connect",
    title: "Connect",
    description: "Install the connector for your platform.",
    connectHint: (platform: Platform | null) => {
      if (platform === "wordpress") return "Install the Rankra Connector plugin and paste the pairing code.";
      if (platform === "shopify") return "Install the Rankra Shopify app (Phase 8).";
      if (platform === "webflow" || platform === "wix") return "Use the Rankra app for your platform (upcoming).";
      return "Use report mode or GitHub PR connector for custom sites.";
    },
  },
  { id: "google", title: "Google", description: "Search Console + GA4 via Composio.", connectHint: () => "" },
  { id: "guardrails", title: "Guardrails", description: "Autonomy, protected pages, dry-run default on.", connectHint: () => "" },
  { id: "baseline", title: "Baseline", description: "Offline rubric audit summary for your first report.", connectHint: () => "" },
] as const;
