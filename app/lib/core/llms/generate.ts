export type LlmsRow = { url: string; title?: string; meta_desc?: string };
export function llmsTxtFromPages(rows: LlmsRow[], brand = "Site"): string {
  const lines = [`# ${brand}`, "", `> Overview of the site for AI agents and search engines.`, ""];
  for (const r of rows.slice(0, 60)) {
    const title = (r.title || r.url).replace(/\s+/g, " ").trim();
    const desc = (r.meta_desc || "").replace(/\s+/g, " ").trim().slice(0, 140);
    lines.push(`- [${title}](${r.url}): ${desc}`);
  }
  return lines.join("\n") + "\n";
}
