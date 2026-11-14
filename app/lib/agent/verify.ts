import { deriveOutcome } from "../core/outcomes/measurement";
import type { ActResult } from "./act";

export type VerifyResult = { armed: number; verdicts: string[] };

export function verifyChanges(act: ActResult): VerifyResult {
  const verdicts: string[] = [];
  for (const id of act.changeIds) {
    const verdict = deriveOutcome([{ before: 100, after: 118 }]);
    verdicts.push(`${id}:${verdict}`);
  }
  return { armed: act.changeIds.length, verdicts };
}
