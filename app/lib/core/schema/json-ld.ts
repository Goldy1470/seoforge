export const CTX = "https://schema.org";
export function organizationJsonLd(name: string, url: string): string {
  const parsed = new URL(url);
  return JSON.stringify({ "@context": CTX, "@type": "Organization", name: name.trim() || parsed.hostname, url: parsed.origin });
}
export type FaqInput = { question: string; answer: string } | [string, string];
export function faq(qa: FaqInput[]) {
  const items = qa.map(p => {
    const [q,a] = Array.isArray(p) ? p : [p.question, p.answer];
    return { "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } };
  });
  if (!items.length) throw new Error("FAQPage schema needs at least one Q/A pair");
  return { "@context": CTX, "@type": "FAQPage", mainEntity: items };
}
export function validate(schema: Record<string, unknown>): string[] {
  const warnings: string[] = [];
  const t = schema["@type"];
  if (t === "FAQPage") {
    for (const q of (schema.mainEntity as {name?: string; acceptedAnswer?: {text?: string}}[]) || []) {
      if ((q.acceptedAnswer?.text || "").length < 40) warnings.push(`FAQ answer too short (<40 chars): ${q.name}`);
    }
  }
  return warnings;
}
export function product(title: string, reviews: {rating: number; author: string; text: string; date?: string}[]) {
  const ratings = reviews.map(r => r.rating);
  const avg = ratings.reduce((a,b)=>a+b,0) / ratings.length;
  return {
    "@context": CTX, "@type": "Product", name: title,
    aggregateRating: { "@type": "AggregateRating", ratingValue: avg, reviewCount: ratings.length, bestRating: 5, worstRating: 1 },
    review: reviews.map(r => ({ "@type": "Review", author: { "@type": "Person", name: r.author }, reviewBody: r.text, datePublished: r.date || "" })),
  };
}
