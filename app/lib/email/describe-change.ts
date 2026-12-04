/** Plain-language names for change-log fields, for anything an owner reads. */
const FIELD_LABELS: Record<string, string> = {
  title: "Page title",
  meta_description: "Search result description",
  alt_text: "Image description",
  schema: "Structured data",
  robots: "AI crawler access rules",
  llms_txt: "AI summary file (llms.txt)",
  canonical: "Preferred page address",
  internal_link: "Link from another page",
  content: "Page content",
  new_page: "New page draft",
  redirect: "Redirect",
  noindex: "Search visibility setting",
};

const STATUS_LABELS: Record<string, string> = {
  applied: "done",
  reverted: "undone",
  draft: "waiting for you",
  preview: "preview only",
  failed: "failed",
};

export function describeField(field: string): string {
  return FIELD_LABELS[field] ?? field.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function describeStatus(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

/** "Page title on /wedding-cakes" — path only when the URL is on the same site. */
export function describeChange(field: string, targetUrl: string): string {
  let where = targetUrl;
  try {
    const u = new URL(targetUrl);
    where = u.pathname === "/" ? "your homepage" : `${u.pathname}${u.search}`;
  } catch {
    // keep the raw value
  }
  return `${describeField(field)} on ${where}`;
}
