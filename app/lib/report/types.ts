import type { Platform } from "@/lib/core/platform/detect";

export type ReportFix = {
  priority: number;
  signalKey: string;
  label: string;
  status: "warn" | "fail";
  recommendation: string;
  copyPaste?: string;
  clickPath?: string;
};

export type FixBundleFiles = {
  "REPORT.md": string;
  "robots.txt": string;
  "llms.txt": string;
  "schema-organization.jsonld": string;
  "titles-metas.csv": string;
};

export type ReportModeResult = {
  url: string;
  platform: Platform;
  rubricScore: number | null;
  fixes: ReportFix[];
  bundle: FixBundleFiles;
  agentAvailable: boolean;
};
