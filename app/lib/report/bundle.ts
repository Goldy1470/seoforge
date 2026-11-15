import { llmsTxtFromPages } from "@/lib/core/llms/generate";
import type { FixBundleFiles } from "./types";

export function buildFixBundle(input: {
  url: string;
  siteName: string;
  title?: string;
  metaDescription?: string;
  rubricScore: number | null;
  fixLines: string[];
}): FixBundleFiles {
  const host = safeHost(input.url);
  const robots = ["User-agent: *", "Allow: /", "", `Sitemap: ${input.url.replace(/\/?$/, "")}/sitemap.xml`].join("\n");
  const llms = llmsTxtFromPages(
    [{ url: input.url, title: input.title ?? host, meta_desc: input.metaDescription }],
    input.siteName,
  );
  const schema = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: input.siteName,
      url: input.url,
    },
    null,
    2,
  );
  const csv = ["url,suggested_title,suggested_meta_description", `${csvEscape(input.url)},${csvEscape(input.title ?? "")},${csvEscape(input.metaDescription ?? "")}`].join("\n");
  const reportMd = [
    "# Rankra report mode",
    "",
    `Site: ${input.url}`,
    `Score snapshot: ${input.rubricScore == null ? "n/a" : (input.rubricScore * 100).toFixed(1) + "%"}`,
    "",
    "_Movement in search is not proven from this audit alone._",
    "",
    "## Prioritized fixes",
    "",
    ...input.fixLines.map((l) => `- ${l}`),
    "",
    "## Bundle files",
    "",
    "- robots.txt",
    "- llms.txt",
    "- schema-organization.jsonld",
    "- titles-metas.csv",
  ].join("\n");
  return {
    "REPORT.md": reportMd,
    "robots.txt": robots,
    "llms.txt": llms,
    "schema-organization.jsonld": schema,
    "titles-metas.csv": csv,
  };
}

function safeHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "example.com";
  }
}

function csvEscape(s: string) {
  if (s.includes(",") || s.includes('"')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
