export type PreviewApplyCandidate = { status: string; riskTier: string; siteActive: boolean; paused: boolean; protectedPage: boolean; currentValue: unknown; beforeValue: unknown };

export function canApplyPreview(candidate: PreviewApplyCandidate): { allowed: boolean; reason?: string } {
  if (candidate.status !== "preview" || candidate.riskTier !== "AUTO") return { allowed: false, reason: "This is no longer an automatic preview." };
  if (!candidate.siteActive || candidate.paused) return { allowed: false, reason: "This site is inactive or paused." };
  if (candidate.protectedPage) return { allowed: false, reason: "This page is protected." };
  if (String(candidate.currentValue ?? "") !== String(candidate.beforeValue ?? "")) return { allowed: false, reason: "The live value has changed since the preview." };
  return { allowed: true };
}
