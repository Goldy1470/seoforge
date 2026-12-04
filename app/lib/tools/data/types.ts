import type { TregEndpointId } from "./catalog";

export type DataCallContext = {
  orgId: string;
  siteId?: string;
  maxCostMicro?: number;
};

export type DataCostRecord = {
  endpointId: TregEndpointId;
  costMicro: number;
  orgId: string;
  siteId?: string;
};

export type KeywordVolumeRow = { keyword: string; volume: number | null; cpc: number | null };
export type SerpRow = { position: number; title: string; url: string; snippet?: string };
export type BacklinkSummary = { referringDomains: number | null; backlinks: number | null; rank?: number | null };
export type AiCitationRef = { title?: string; url: string; source?: string };
export type AiOverviewResult = { query: string; references: AiCitationRef[]; raw?: unknown };

export interface DataProvider {
  getSpendMicro?(): number;
  keywordVolume(keywords: string[], ctx: DataCallContext): Promise<KeywordVolumeRow[]>;
  serpOrganic(keyword: string, locationCode: number, ctx: DataCallContext): Promise<SerpRow[]>;
  backlinksSummary(target: string, ctx: DataCallContext): Promise<BacklinkSummary>;
  backlinkCompetitors(domain: string, ctx: DataCallContext): Promise<string[]>;
  rankedKeywords(domain: string, ctx: DataCallContext): Promise<SerpRow[]>;
  aiOverviewCitations(query: string, ctx: DataCallContext): Promise<AiOverviewResult>;
}
