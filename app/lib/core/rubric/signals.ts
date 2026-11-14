import { allBots } from "../ai-bots/registry";
import { OPENING_CHARS, OPENING_WORDS, checkDescriptionOpening } from "../product-description/opening";
import type { AuditContext } from "./context";
import {
  classifyLinks, collectDates, countPhrases, fleschReadingEase, isAuthorityHost,
  jsonLd, metaContent, robotsGroups, round2, textOf, typesOf,
} from "./helpers";
import type { RubricEvaluator, SignalVerdict } from "./score";

const HIGH_VALUE_TYPES = new Set([
  "article", "newsarticle", "blogposting", "product", "faqpage", "howto",
  "recipe", "review", "qapage", "techarticle", "medicalwebpage", "event", "softwareapplication",
]);

const FIRST_PERSON_PHRASES = [
  "we tested", "we built", "we found", "we measured", "we analyzed", "we analysed",
  "in our experience", "in our testing", "our team", "i tested", "i built", "i found",
  "we ran", "we compared", "when we",
];

const STATISTIC = /(\$|€|£|₺|%)?\s?\d[\d.,]*\s?(%|percent|million|billion|k\b)?/gi;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const AI_BOT_TOKENS = allBots().map((b) => b.userAgent.toLowerCase());

function sig(key: string, evaluate: RubricEvaluator["evaluate"]): RubricEvaluator {
  return { key, evaluate };
}

function headingLevel(tagName: string | undefined): number {
  const m = (tagName || "").match(/\d/);
  return m ? parseInt(m[0], 10) : 0;
}

export const evaluateStructuralDepth = (ctx: AuditContext): SignalVerdict => {
  const present = new Set<number>();
  let skips = 0;
  let prev = 0;
  ctx.$("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const lvl = headingLevel(ctx.$(el).prop("tagName")?.toString());
    if (!lvl) return;
    present.add(lvl);
    if (prev && lvl > prev + 1) skips += 1;
    prev = lvl;
  });
  const depth = present.size;
  const hasNesting = [1, 2, 3].every((l) => present.has(l));
  let status: SignalVerdict["status"] = "fail";
  let score = 0.2;
  if (hasNesting && skips === 0) { status = "pass"; score = 1; }
  else if (depth >= 2) { status = "warn"; score = 0.6; }
  return { status, score, evidence: { depth, levelSkips: skips, levels: [...present].sort((a, b) => a - b) } };
};

export const evaluateInternalLinking = (ctx: AuditContext): SignalVerdict => {
  const count = classifyLinks(ctx).internal.length;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (count >= 5) { status = "pass"; score = 1; }
  else if (count >= 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { internalLinks: count } };
};

export const evaluatePageWeight = (ctx: AuditContext): SignalVerdict => {
  const kb = Math.floor(ctx.html_bytes / 1024);
  let status: SignalVerdict["status"] = "pass";
  let score = 1;
  if (kb > 1024) { status = "fail"; score = 0; }
  else if (kb > 500) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { htmlKb: kb } };
};

export const evaluateJsonLdPresence = (ctx: AuditContext): SignalVerdict => {
  const total = jsonLd(ctx.$).total;
  return { status: total > 0 ? "pass" : "fail", score: total > 0 ? 1 : 0, evidence: { blockCount: total } };
};

export const evaluateJsonLdValidity = (ctx: AuditContext): SignalVerdict => {
  const data = jsonLd(ctx.$);
  const { nodes, total, valid } = data;
  if (total === 0) return { status: "fail", score: 0, evidence: { reason: "no JSON-LD blocks" } };
  let wellFormed = 0;
  for (const node of nodes) {
    const ctxStr = JSON.stringify(node["@context"] ?? "").toLowerCase();
    if (ctxStr.includes("schema.org") && typesOf(node).length) wellFormed += 1;
  }
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (valid === total && wellFormed > 0) { status = "pass"; score = 1; }
  else if (valid > 0 && wellFormed > 0) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { blocks: total, parsed: valid, wellFormedNodes: wellFormed } };
};

export const evaluateJsonLdRelevance = (ctx: AuditContext): SignalVerdict => {
  const nodes = jsonLd(ctx.$).nodes;
  const allTypes = nodes.flatMap((n) => typesOf(n));
  if (!allTypes.length) return { status: "fail", score: 0, evidence: { types: [] } };
  const hasHigh = allTypes.some((t) => HIGH_VALUE_TYPES.has(t));
  return {
    status: hasHigh ? "pass" : "warn",
    score: hasHigh ? 1 : 0.5,
    evidence: { types: [...new Set(allTypes)].slice(0, 8) },
  };
};

export const evaluateFaqSchema = (ctx: AuditContext): SignalVerdict => {
  const nodes = jsonLd(ctx.$).nodes;
  const faq = nodes.find((n) => typesOf(n).includes("faqpage"));
  const main = faq?.mainEntity;
  const qa = Array.isArray(main) ? main.length : 0;
  const ok = !!faq && qa >= 2;
  return { status: ok ? "pass" : "fail", score: ok ? 1 : 0, evidence: { faqPage: !!faq, questionCount: qa } };
};

export const evaluateH1Quality = (ctx: AuditContext): SignalVerdict => {
  const h1s = ctx.$("h1");
  const count = h1s.length;
  const text = count ? h1s.first().text().replace(/\s+/g, " ").trim() : "";
  const length = text.length;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (count === 1 && length >= 20 && length <= 70) { status = "pass"; score = 1; }
  else if (count >= 1 && length >= 10 && length <= 90) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { count, length, text: text.slice(0, 120) } };
};

export const evaluateH2Coverage = (ctx: AuditContext): SignalVerdict => {
  const count = ctx.$("h2").length;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (count >= 3) { status = "pass"; score = 1; }
  else if (count >= 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { h2Count: count } };
};

export const evaluateLists = (ctx: AuditContext): SignalVerdict => {
  let withThree = 0;
  let anyList = 0;
  ctx.$("ul, ol").each((_, el) => {
    anyList += 1;
    const items = ctx.$(el).children("li");
    if (items.length >= 3) withThree += 1;
  });
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (withThree >= 1) { status = "pass"; score = 1; }
  else if (anyList >= 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { lists: anyList, listsWith3PlusItems: withThree } };
};

export const evaluateTables = (ctx: AuditContext): SignalVerdict => {
  const tables = ctx.$("table");
  let structured = 0;
  tables.each((_, el) => {
    if (ctx.$(el).find("thead").length && ctx.$(el).find("tbody").length) structured += 1;
  });
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (structured >= 1) { status = "pass"; score = 1; }
  else if (tables.length >= 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { tables: tables.length, structuredTables: structured } };
};

export const evaluateAltText = (ctx: AuditContext): SignalVerdict => {
  const imgs = ctx.$("img");
  const total = imgs.length;
  if (total === 0) return { status: "na", score: null, evidence: { images: 0 } };
  let withAlt = 0;
  imgs.each((_, el) => {
    const alt = ctx.$(el).attr("alt");
    if (typeof alt === "string" && alt.trim()) withAlt += 1;
  });
  const ratio = withAlt / total;
  const status: SignalVerdict["status"] = ratio >= 0.8 ? "pass" : ratio >= 0.5 ? "warn" : "fail";
  return { status, score: round2(ratio), evidence: { images: total, withAlt, ratio: round2(ratio) } };
};

export const evaluateOpenGraph = (ctx: AuditContext): SignalVerdict => {
  const tags = ["og:title", "og:description", "og:image", "og:type"];
  const present = tags.filter((t) => metaContent(ctx.$, t));
  const n = present.length;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (n === 4) { status = "pass"; score = 1; }
  else if (n >= 1) { status = "warn"; score = n / 4; }
  return {
    status,
    score: round2(score),
    evidence: { present, missing: tags.filter((t) => !present.includes(t)) },
  };
};

export const evaluateOutboundAuthorityLinks = (ctx: AuditContext): SignalVerdict => {
  const external = classifyLinks(ctx).external;
  const authority = [...new Set(external.filter(isAuthorityHost))];
  const count = authority.length;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (count >= 2) { status = "pass"; score = 1; }
  else if (count === 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { authorityHosts: authority.slice(0, 8), count } };
};

export const evaluateCitationDensity = (ctx: AuditContext): SignalVerdict => {
  const external = classifyLinks(ctx).external;
  const per1000 = ctx.word_count > 0 ? (external.length / ctx.word_count) * 1000 : 0;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (per1000 >= 2) { status = "pass"; score = 1; }
  else if (per1000 >= 1) { status = "warn"; score = 0.5; }
  return {
    status,
    score,
    evidence: { outboundLinks: external.length, words: ctx.word_count, per1000Words: Math.round(per1000 * 10) / 10 },
  };
};

export const evaluateStatisticDensity = (ctx: AuditContext): SignalVerdict => {
  const matches = [...ctx.text.matchAll(STATISTIC)];
  const numeric = matches.filter((m) => /\d/.test(m[0])).length;
  const per1000 = ctx.word_count > 0 ? (numeric / ctx.word_count) * 1000 : 0;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (per1000 >= 3) { status = "pass"; score = 1; }
  else if (per1000 >= 1.5) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { numericClaims: numeric, per1000Words: Math.round(per1000 * 10) / 10 } };
};

export const evaluateQuotations = (ctx: AuditContext): SignalVerdict => {
  const count = ctx.$("blockquote, q").length;
  return { status: count >= 1 ? "pass" : "fail", score: count >= 1 ? 1 : 0, evidence: { quotations: count } };
};

export const evaluateAuthorByline = (ctx: AuditContext): SignalVerdict => {
  const nodes = jsonLd(ctx.$).nodes;
  const hasAuthor = (node: Record<string, unknown>) => {
    const a = node.author;
    if (!a) return false;
    const candidates = Array.isArray(a) ? a : [a];
    return candidates.some(
      (x) => (typeof x === "string" && x.trim()) || (x && typeof x === "object" && (x as { name?: string }).name),
    );
  };
  const schemaAuthor = nodes.some(hasAuthor);
  const metaAuthor = metaContent(ctx.$, "author") !== null;
  const relAuthor = ctx.$('a[rel="author"]').length > 0
    || ctx.$("*").toArray().some((el) => /byline|author/i.test((ctx.$(el).attr("class") || "").toLowerCase()));
  const textByline = /\bby\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/.test(ctx.text.slice(0, 2000));
  const found = schemaAuthor || metaAuthor || relAuthor || textByline;
  return {
    status: found ? "pass" : "fail",
    score: found ? 1 : 0,
    evidence: { schemaAuthor, metaAuthor, relAuthor, textByline },
  };
};

export const evaluateDateMarkup = (ctx: AuditContext): SignalVerdict => {
  const dates = collectDates(ctx);
  return { status: dates.length ? "pass" : "fail", score: dates.length ? 1 : 0, evidence: { dateSignals: dates.length } };
};

export const evaluateFreshness = (ctx: AuditContext): SignalVerdict => {
  const dates = collectDates(ctx);
  if (!dates.length) return { status: "fail", score: 0, evidence: { reason: "no date markup" } };
  const newest = Math.max(...dates);
  const ageDays = Math.floor((ctx.now - newest) / 86400);
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (ageDays <= 365) { status = "pass"; score = 1; }
  else if (ageDays <= 730) { status = "warn"; score = 0.5; }
  return {
    status,
    score,
    evidence: {
      ageDays,
      newest: new Date(newest * 1000).toISOString().slice(0, 10),
    },
  };
};

export const evaluateReadability = (ctx: AuditContext): SignalVerdict => {
  const flesch = fleschReadingEase(ctx.text);
  if (flesch === null) return { status: "na", score: null, evidence: { reason: "not enough text" } };
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (flesch >= 50 && flesch <= 70) { status = "pass"; score = 1; }
  else if ((flesch >= 30 && flesch < 50) || (flesch > 70 && flesch <= 80)) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { fleschReadingEase: Math.round(flesch) } };
};

export const evaluateLength = (ctx: AuditContext): SignalVerdict => {
  const words = ctx.word_count;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (words >= 800 && words <= 3000) { status = "pass"; score = 1; }
  else if ((words >= 400 && words < 800) || (words > 3000 && words <= 5000)) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { words } };
};

export const evaluateYoutubeEmbed = (ctx: AuditContext): SignalVerdict => {
  const has = ctx.$('iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"], iframe[src*="youtu.be"]').length > 0;
  return { status: has ? "pass" : "fail", score: has ? 1 : 0, evidence: { youtubeEmbed: has } };
};

export const evaluateProductDescriptionOpening = (ctx: AuditContext): SignalVerdict => {
  const nodes = jsonLd(ctx.$).nodes;
  const product = nodes.find((n) => typesOf(n).some((t) => t === "product" || t === "productgroup"));
  if (!product) return { status: "na", score: null, evidence: { reason: "not a product page" } };
  const itemprop = ctx.$('[itemprop="description"]').first();
  let description =
    textOf(product.description) || (itemprop.length ? itemprop.text() : "");
  description = description.replace(/<[^>]+>/g, " ").trim();
  if (!description) return { status: "na", score: null, evidence: { reason: "no product description" } };
  const result = checkDescriptionOpening(description, textOf(product.name), textOf(product.brand));
  const typeOk = result.namesType !== false;
  const attributesOk = result.attributes.length >= 2;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (typeOk && attributesOk) { status = "pass"; score = 1; }
  else if (typeOk || attributesOk) { status = "warn"; score = 0.5; }
  const openingWords = result.opening.split(/\s+/);
  const last = openingWords.slice(-6).join(" ");
  const reason =
    `ChatGPT appears to stop reading a product description after about ${OPENING_WORDS} words ` +
    `or ${OPENING_CHARS} characters, here at "…${last}". Product type named there: ` +
    `${result.namesType === null ? "unknown" : result.namesType ? "yes" : "no"}. ` +
    `Key attributes there: ${result.attributes.length ? result.attributes.join(", ") : "none"}.`;
  return {
    status,
    score,
    evidence: {
      reason,
      cut: result.opening.length,
      namesType: result.namesType,
      attributes: result.attributes,
    },
  };
};

export const evaluateHttps = (ctx: AuditContext): SignalVerdict => {
  const isHttps = ctx.protocol === "https";
  let mixed = 0;
  if (isHttps) {
    ctx.$("script[src], link[href], img[src], iframe[src], source[src]").each((_, el) => {
      const ref = ctx.$(el).attr("src") || ctx.$(el).attr("href") || "";
      if (/^http:\/\//i.test(ref)) mixed += 1;
    });
  }
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (isHttps && mixed === 0) { status = "pass"; score = 1; }
  else if (isHttps) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { https: isHttps, mixedContentRefs: mixed } };
};

export const evaluateAiBotAccess = (ctx: AuditContext): SignalVerdict => {
  const robotsTxt = ctx.robots_txt || "";
  if (!robotsTxt) return { status: "warn", score: 0.5, evidence: { robotsTxt: false } };
  const lower = robotsTxt.toLowerCase();
  const mentioned = AI_BOT_TOKENS.filter((b) => lower.includes(b));
  const groups = robotsGroups(robotsTxt);
  const blockedBots = mentioned.filter(
    (b) =>
      groups.some((g) => g.disallow_all && g.agents.includes(b)) &&
      !groups.some((g) => g.allow_all && g.agents.includes(b)),
  );
  const blocked = blockedBots.length > 0;
  let status: SignalVerdict["status"] = "warn";
  let score = 0.5;
  if (blocked) { status = "fail"; score = 0; }
  else if (mentioned.length) { status = "pass"; score = 1; }
  return { status, score, evidence: { aiBotsMentioned: mentioned, blocked, blockedBots } };
};

export const evaluateLlmsTxtPresence = (ctx: AuditContext): SignalVerdict => {
  const present = !!(ctx.llms_txt && ctx.llms_txt.trim());
  return { status: present ? "pass" : "fail", score: present ? 1 : 0, evidence: { llmsTxt: present } };
};

export const evaluateCanonical = (ctx: AuditContext): SignalVerdict => {
  const href = (ctx.$('link[rel="canonical"]').attr("href") || "").trim();
  const present = !!href;
  return { status: present ? "pass" : "fail", score: present ? 1 : 0, evidence: { canonical: href || null } };
};

export const evaluateViewport = (ctx: AuditContext): SignalVerdict => {
  const present = metaContent(ctx.$, "viewport") !== null;
  return { status: present ? "pass" : "fail", score: present ? 1 : 0, evidence: { viewport: present } };
};

export const evaluateTwitterCard = (ctx: AuditContext): SignalVerdict => {
  const card = metaContent(ctx.$, "twitter:card");
  const image = metaContent(ctx.$, "twitter:image");
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (card && image) { status = "pass"; score = 1; }
  else if (card) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { card, hasImage: image !== null } };
};

export const evaluateMetaDescription = (ctx: AuditContext): SignalVerdict => {
  const desc = metaContent(ctx.$, "description");
  const length = desc ? desc.length : 0;
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (length >= 80 && length <= 160) { status = "pass"; score = 1; }
  else if (length > 0) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { length } };
};

export const evaluateFirstPerson = (ctx: AuditContext): SignalVerdict => {
  const hits = countPhrases(ctx.text, FIRST_PERSON_PHRASES);
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (hits >= 2) { status = "pass"; score = 1; }
  else if (hits === 1) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { evidencePhrases: hits } };
};

export const evaluatePrivacyTerms = (ctx: AuditContext): SignalVerdict => {
  let privacy = false;
  let terms = false;
  ctx.$("a[href]").each((_, el) => {
    const href = (ctx.$(el).attr("href") || "").toLowerCase();
    const text = ctx.$(el).text().toLowerCase();
    const blob = `${href} ${text}`;
    if (/privacy/.test(blob)) privacy = true;
    if (/terms|tos\b|conditions/.test(blob)) terms = true;
  });
  let status: SignalVerdict["status"] = "fail";
  let score = 0;
  if (privacy && terms) { status = "pass"; score = 1; }
  else if (privacy || terms) { status = "warn"; score = 0.5; }
  return { status, score, evidence: { privacy, terms } };
};

export const evaluateContactInfo = (ctx: AuditContext): SignalVerdict => {
  const hasMailto = ctx.$('a[href^="mailto:"]').length > 0;
  const hasTel = ctx.$('a[href^="tel:"]').length > 0;
  let contactLink = false;
  ctx.$("a[href]").each((_, el) => {
    const blob = `${(ctx.$(el).attr("href") || "").toLowerCase()} ${ctx.$(el).text().toLowerCase()}`;
    if (/contact|iletişim|kontakt/.test(blob)) contactLink = true;
  });
  const emailInText = EMAIL.test(ctx.text);
  const found = hasMailto || hasTel || contactLink || emailInText;
  return {
    status: found ? "pass" : "fail",
    score: found ? 1 : 0,
    evidence: { mailto: hasMailto, tel: hasTel, contactLink, emailInText },
  };
};

export const signalRegistry: RubricEvaluator[] = [
  sig("structural-depth", evaluateStructuralDepth),
  sig("internal-linking", evaluateInternalLinking),
  sig("page-weight", evaluatePageWeight),
  sig("json-ld-presence", evaluateJsonLdPresence),
  sig("json-ld-validity", evaluateJsonLdValidity),
  sig("json-ld-relevance", evaluateJsonLdRelevance),
  sig("faq-schema", evaluateFaqSchema),
  sig("h1-quality", evaluateH1Quality),
  sig("h2-coverage", evaluateH2Coverage),
  sig("lists", evaluateLists),
  sig("tables", evaluateTables),
  sig("alt-text", evaluateAltText),
  sig("open-graph", evaluateOpenGraph),
  sig("outbound-authority-links", evaluateOutboundAuthorityLinks),
  sig("citation-density", evaluateCitationDensity),
  sig("statistic-density", evaluateStatisticDensity),
  sig("quotations", evaluateQuotations),
  sig("author-byline", evaluateAuthorByline),
  sig("date-markup", evaluateDateMarkup),
  sig("freshness", evaluateFreshness),
  sig("readability", evaluateReadability),
  sig("length", evaluateLength),
  sig("youtube-embed", evaluateYoutubeEmbed),
  sig("product-description-opening", evaluateProductDescriptionOpening),
  sig("https", evaluateHttps),
  sig("ai-bot-access", evaluateAiBotAccess),
  sig("llms-txt-presence", evaluateLlmsTxtPresence),
  sig("canonical", evaluateCanonical),
  sig("viewport", evaluateViewport),
  sig("twitter-card", evaluateTwitterCard),
  sig("meta-description", evaluateMetaDescription),
  sig("first-person", evaluateFirstPerson),
  sig("privacy-terms", evaluatePrivacyTerms),
  sig("contact-info", evaluateContactInfo),
];
