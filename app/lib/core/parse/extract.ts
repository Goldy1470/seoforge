import * as cheerio from "cheerio";
export type ParsedPage = { title?: string; metaDesc?: string; h1?: string; headings: string[]; jsonLdCount: number; missingAlts: number; wordCount: number; hasViewport: boolean };
export function extractPage(html: string): ParsedPage {
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  const text = $("body").text().replace(/\s+/g," ").trim();
  const headings = $("h2,h3").map((_,el)=>$(el).text().trim()).get().filter(Boolean);
  let jsonLd = 0;
  $('script[type="application/ld+json"]').each((_,el)=>{ try { JSON.parse($(el).html()||""); jsonLd+=1; } catch {} });
  const imgs = $("img");
  let missingAlts = 0;
  imgs.each((_,el)=>{ if (!$(el).attr("alt")) missingAlts++; });
  return {
    title: $("title").first().text().trim() || undefined,
    metaDesc: $('meta[name="description"]').attr("content")?.trim(),
    h1: $("h1").first().text().trim() || undefined,
    headings,
    jsonLdCount: jsonLd,
    missingAlts,
    wordCount: text.split(/\s+/).filter(Boolean).length,
    hasViewport: !!$('meta[name="viewport"]').length,
  };
}
