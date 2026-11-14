export type JournalEntry = { before: Record<string, unknown>; after: Record<string, unknown> };

export class Journal {
  private entries = new Map<string, JournalEntry>();
  record(changeId: string, before: Record<string, unknown>, after: Record<string, unknown>) {
    this.entries.set(changeId, { before, after });
  }
  revert(changeId: string) {
    const row = this.entries.get(changeId);
    if (!row) return null;
    this.entries.delete(changeId);
    return row.before;
  }
}
