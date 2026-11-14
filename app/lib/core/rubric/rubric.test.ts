import { describe, it, expect } from "vitest";
import { CATEGORIES, RUBRIC_VERSION, SIGNALS_BY_KEY, describeSignal, DEFERRED_SIGNAL_KEYS } from "./meta";
import { scoreAudit } from "./score";
import { runSignals } from "./run";
import { signalRegistry } from "./signals";
import { auditContextFromHtml, normalizeUrl } from "./context";

const NOW = Date.UTC(2026, 5, 1) / 1000;

function ctx(html: string, extra: Parameters<typeof auditContextFromHtml>[1] = {}) {
  return auditContextFromHtml(html, { now: NOW, robots_txt: "", llms_txt: "", ...extra });
}

function sig(key: string) {
  const s = signalRegistry.find((x) => x.key === key);
  if (!s) throw new Error(`missing ${key}`);
  return s;
}

function productLd(fields: Record<string, unknown>) {
  const payload = { "@context": "https://schema.org", "@type": "Product", ...fields };
  return `<script type="application/ld+json">${JSON.stringify(payload)}</script>`;
}

describe("rubric metadata", () => {
  it("matches legacy shape", () => {
    expect(RUBRIC_VERSION).toBe("v1.1");
    expect(Object.keys(SIGNALS_BY_KEY)).toHaveLength(48);
    const weights = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.weight]));
    expect(Object.keys(weights).sort()).toEqual(["authority", "content", "eeat", "structure", "trust"]);
    expect(CATEGORIES.reduce((s, c) => s + c.weight, 0)).toBeCloseTo(1, 9);
    for (const cat of CATEGORIES) {
      const n = Object.values(SIGNALS_BY_KEY).filter((s) => s.category === cat.key).length;
      expect(n).toBe(cat.signalCount);
    }
    expect(describeSignal("faq-schema")?.category).toBe("structure");
    expect(describeSignal("nope")).toBeNull();
  });
});

describe("scorer", () => {
  it("partial coverage ignores na", () => {
    const rows = Object.keys(SIGNALS_BY_KEY).map((key) => ({ key, status: "pass" as const, score: 1, evidence: {} }));
    rows[0] = { key: rows[0].key, status: "na", score: null, evidence: {} };
    const s = scoreAudit(rows);
    expect(s.total_score).toBe(1);
  });
});

describe("signal registry", () => {
  it("has 34 deterministic evaluators", () => {
    expect(signalRegistry).toHaveLength(34);
    expect(DEFERRED_SIGNAL_KEYS).toHaveLength(14);
  });
});

describe("representative signals", () => {
  it("structural-depth", () => {
    const pass = sig("structural-depth").evaluate(ctx("<h1>A</h1><h2>B</h2><h3>C</h3>"));
    expect(pass).toMatchObject({ status: "pass", score: 1, evidence: { depth: 3, levelSkips: 0, levels: [1, 2, 3] } });
    const fail = sig("structural-depth").evaluate(ctx("<h1>A</h1>"));
    expect(fail.status).toBe("fail");
  });

  it("internal-linking buckets", () => {
    const five = Array.from({ length: 5 }, (_, i) => `<a href="/p${i}">p</a>`).join("");
    expect(sig("internal-linking").evaluate(ctx(five)).status).toBe("pass");
    expect(sig("internal-linking").evaluate(ctx('<a href="/one">o</a>')).status).toBe("warn");
    expect(sig("internal-linking").evaluate(ctx("<p>none</p>")).status).toBe("fail");
  });

  it("json-ld validity", () => {
    const good = productLd({ name: "X", brand: "B", description: "ok" });
    const broken = '<script type="application/ld+json">{not json';
    const html = `<head>${good}${broken}</head>`;
    expect(sig("json-ld-presence").evaluate(ctx(html)).status).toBe("pass");
    const v = sig("json-ld-validity").evaluate(ctx(html));
    expect(v.status).toBe("warn");
    expect(v.evidence.parsed).toBe(1);
  });

  it("full run completes", () => {
    const html = `<html><head><title>T</title><meta name="description" content="${"x".repeat(100)}"><link rel="canonical" href="https://example.com/"><meta name="viewport" content="width=device-width"></head><body><h1>Title here for length ok</h1><h2>a</h2><h2>b</h2><h2>c</h2><p>${"word ".repeat(900)}</p></body></html>`;
    const results = runSignals(ctx(html, { url: "https://example.com/page" }));
    expect(results).toHaveLength(34);
    const score = scoreAudit(results);
    expect(score.total_score).not.toBeNull();
    expect(score.total_score!).toBeGreaterThanOrEqual(0);
    expect(score.total_score!).toBeLessThanOrEqual(1);
  });
});

describe("normalizeUrl", () => {
  it("adds scheme", () => {
    expect(normalizeUrl("example.com/page")).toBe("https://example.com/page");
  });
  it("rejects empty", () => {
    expect(() => normalizeUrl("  ")).toThrow();
  });
});
