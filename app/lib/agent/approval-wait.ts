export type ApprovalWaitResult = "none" | "completed" | "timeout";
export async function waitForApprovalDecisions(input: {
  approvalIds: string[];
  existingTokenId?: string | null;
  deps: {
    createToken(): Promise<{ id: string }>;
    attachToken(ids: string[], tokenId: string): Promise<void>;
    pendingIds(ids: string[]): Promise<string[]>;
    completeToken(tokenId: string): Promise<void>;
    waitForToken(tokenId: string): Promise<{ ok: boolean }>;
  };
}): Promise<ApprovalWaitResult> {
  if (!input.approvalIds.length) return "none";
  const tokenId = input.existingTokenId ?? (await input.deps.createToken()).id;
  if (!input.existingTokenId) await input.deps.attachToken(input.approvalIds, tokenId);
  const pending = await input.deps.pendingIds(input.approvalIds);
  if (!pending.length) {
    await input.deps.completeToken(tokenId);
    return "completed";
  }
  const result = await input.deps.waitForToken(tokenId);
  return result.ok ? "completed" : "timeout";
}
