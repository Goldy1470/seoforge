import type { CitationCheckRecord } from "./types";

export interface CitationStore {
  insertMany(rows: CitationCheckRecord[]): Promise<void>;
  listForSite(siteId: string, limit?: number): Promise<CitationCheckRecord[]>;
}

export function createMemoryCitationStore(): CitationStore {
  const rows: CitationCheckRecord[] = [];
  return {
    async insertMany(batch) {
      rows.push(...batch);
    },
    async listForSite(siteId, limit = 100) {
      return rows.filter((r) => r.siteId === siteId).slice(-limit);
    },
  };
}
