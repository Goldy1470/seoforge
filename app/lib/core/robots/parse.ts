export function parseRobots(text: string): Record<string, { disallow: string[]; allow: string[] }> {
  const sections: Record<string, { disallow: string[]; allow: string[] }> = {};
  let current: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = (k || "").trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") { current = [value.toLowerCase()]; for (const ua of current) sections[ua] = sections[ua] || { disallow: [], allow: [] }; }
    else if ((key === "disallow" || key === "allow") && current.length) {
      for (const ua of current) (sections[ua] ||= { disallow: [], allow: [] })[key].push(value);
    }
  }
  return sections;
}
