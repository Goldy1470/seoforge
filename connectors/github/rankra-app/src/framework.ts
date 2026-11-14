export type RepoFramework = "nextjs" | "astro" | "hugo" | "gatsby" | "html" | "unknown";

export function detectFramework(paths: string[]): RepoFramework {
  const p = new Set(paths.map((x) => x.toLowerCase()));
  if (p.has("next.config.js") || p.has("next.config.mjs") || p.has("next.config.ts")) return "nextjs";
  if (p.has("astro.config.mjs") || p.has("astro.config.ts")) return "astro";
  if (p.has("config.toml") && paths.some((x) => x.includes("hugo"))) return "hugo";
  if (p.has("gatsby-config.js") || p.has("gatsby-config.ts")) return "gatsby";
  if (paths.some((x) => x.endsWith(".html"))) return "html";
  return "unknown";
}
