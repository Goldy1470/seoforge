import type { OpportunityCandidate } from "./opportunities";

export type ProposedTextField = "title" | "meta_description" | "alt_text" | "internal_link";
export type ProposalValidation = { valid: true } | { valid: false; reasons: string[] };

const CLAIM_PATTERN = /\$\s?\d+(?:,\d{3})*(?:\.\d{1,2})?|\b\d+(?:\.\d{1,2})?\s?(?:usd|inr|eur|gbp)\b|\b(?:free|guarantee(?:d)?|money back|lowest price)\b/gi;

const STOPWORDS: Record<string, string[]> = {
  en: ["the", "and", "with", "for", "your", "from", "this", "that", "how", "are"],
  es: ["el", "la", "los", "las", "con", "para", "desde", "que", "como", "una"],
  fr: ["le", "la", "les", "avec", "pour", "dans", "des", "une", "est", "vous"],
  de: ["der", "die", "das", "und", "mit", "für", "von", "ist", "eine", "einen"],
  pt: ["o", "a", "os", "as", "com", "para", "que", "uma", "dos", "das"],
};
const COMMON_WORDS = new Set(["a", "an", "the", "and", "or", "to", "of", "in", "on", "for", "with", "by", "from", "this", "that", "is", "are", "be", "as"]);

function languageOf(value: string): string | null {
  if (/[\u0600-\u06ff]/.test(value)) return "ar";
  if (/[\u0900-\u097f]/.test(value)) return "hi";
  if (/[\u4e00-\u9fff]/.test(value)) return "zh";
  const words = new Set(value.toLowerCase().match(/[a-záéíóúüñàâçèêëîïôûùüÿœßäö]+/g) ?? []);
  const ranking = Object.entries(STOPWORDS).map(([language, stopwords]) => ({ language, score: stopwords.filter((word) => words.has(word)).length })).sort((a, b) => b.score - a.score);
  return ranking[0] && ranking[0].score >= 2 ? ranking[0].language : null;
}

export function validateProposal(
  candidate: OpportunityCandidate,
  proposedValue: string | undefined,
  sourceText: string,
): ProposalValidation {
  const textField = candidate.type === "title" || candidate.type === "meta_description" || candidate.type === "alt_text" || candidate.type === "internal_link";
  if (!textField) return { valid: true };
  const reasons: string[] = [];
  const value = proposedValue?.trim() ?? "";
  if (!value) return { valid: false, reasons: ["Proposal is empty."] };
  if (candidate.currentValue?.trim().toLowerCase() === value.toLowerCase()) reasons.push("Proposal is identical to the current value.");
  const limit = candidate.type === "title" ? 60 : candidate.type === "meta_description" ? 155 : candidate.type === "alt_text" ? 125 : 125;
  const min = candidate.type === "meta_description" ? 70 : candidate.type === "alt_text" ? 5 : 1;
  if (value.length > limit) reasons.push(`Proposal is longer than ${limit} characters.`);
  if (value.length < min) reasons.push(`Proposal is shorter than ${min} characters.`);
  const words = (value.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((word) => !COMMON_WORDS.has(word));
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  if ([...counts.values()].some((count) => count > 2)) reasons.push("A word is repeated more than twice.");
  const sourceClaims = new Set((sourceText.match(CLAIM_PATTERN) ?? []).map((claim) => claim.toLowerCase().replace(/\s+/g, " ").trim()));
  const unsupportedClaims = (value.match(CLAIM_PATTERN) ?? []).filter((claim) => !sourceClaims.has(claim.toLowerCase().replace(/\s+/g, " ").trim()));
  if (unsupportedClaims.length) reasons.push("Proposal adds a price or guarantee that is not on the page.");
  const pageLanguage = languageOf(sourceText || candidate.currentValue || "");
  const proposalLanguage = languageOf(value);
  if (pageLanguage && proposalLanguage && pageLanguage !== proposalLanguage) reasons.push("Proposal language does not match the page.");
  return reasons.length ? { valid: false, reasons } : { valid: true };
}
