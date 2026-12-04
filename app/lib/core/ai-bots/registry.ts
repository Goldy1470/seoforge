import bots from "../data/ai_bots.json";
export type Bot = { key: string; name: string; operator: string; type: string; userAgent: string; verified: boolean };
export function allBots(): Bot[] { return (bots as {bots: Bot[]}).bots; }
export function tokenMatch(ua: string, token: string): boolean {
  const t = token.toLowerCase(), u = ua.toLowerCase();
  const re = new RegExp(`(?:^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}(?:[^a-z0-9]|$)`);
  return re.test(u);
}
