export type RiskTier = "AUTO" | "APPROVAL" | "NEVER";

export type SitePlatform = "wordpress" | "shopify" | "webflow" | "wix" | "github" | "custom" | "unknown";

export type SeoFields = {
  title?: string;
  metaDescription?: string;
  canonical?: string;
  robots?: string;
  schemaJsonLd?: string;
  llmsTxt?: string;
};

export type ContentRef = { id: string; kind: "page" | "post" | "product" | "collection"; url?: string };

export type WriteResult = { changeId: string; status: "applied" | "draft" | "skipped" };

export interface SiteConnector {
  detect(): Promise<SitePlatform>;
  listContent(): Promise<ContentRef[]>;
  getContent(ref: ContentRef): Promise<{ html?: string; fields?: SeoFields }>;
  getSeoFields(ref: ContentRef): Promise<SeoFields>;
  setSeoFields(ref: ContentRef, fields: SeoFields, tier: RiskTier): Promise<WriteResult>;
  /** Optional adapter support for a real platform draft; missing means save proposal only. */
  stageApproval?(ref: ContentRef, field: string, value: string): Promise<WriteResult>;
  setAltText(ref: ContentRef, imageId: string, alt: string): Promise<WriteResult>;
  setSchema(ref: ContentRef, jsonLd: string): Promise<WriteResult>;
  setRobotsRules(rules: string): Promise<WriteResult>;
  setLlmsTxt(body: string): Promise<WriteResult>;
  createDraft(ref: Partial<ContentRef> & { title?: string }, body: string): Promise<WriteResult>;
  publishApproved(changeId: string): Promise<WriteResult>;
  setRedirect(from: string, to: string): Promise<WriteResult>;
  revert(changeId: string): Promise<WriteResult>;
  health(): Promise<{ ok: boolean; details?: Record<string, unknown> }>;
}

export type GuardrailContext = {
  orgId: string;
  siteId: string;
  dryRun: boolean;
  killSwitch: boolean;
  protectedPaths: string[];
  maxChangesPerRun: number;
  maxDraftsPerMonth?: number;
  draftsThisMonth?: number;
  changesApplied: number;
  autonomy: "approve_all" | "auto_low" | "auto_all_auto";
  /** false when org lacks paid agent entitlement */
  billingAllowsWrites?: boolean;
  billingWritePauseReason?: string;
};

export type GuardrailDecision = { allowed: boolean; reason?: string; effectiveTier: RiskTier };
