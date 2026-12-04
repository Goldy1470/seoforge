export const OPENING_WORDS = 40, OPENING_CHARS = 250, MIN_ATTR = 2;
const MEASURE = /(?<![\w.,])\d+(?:[.,]\d+)?\s?(?:mm|cm|km|m|mg|kg|g|lbs?|oz|ml|l|inch(?:es)?|ft|"|w|kw|v|mah|wh|gb|tb|hz|ghz|mp|%)(?![\w])/gi;
const TERMS = ["organic cotton","cotton","wool","waterproof","breathable","lightweight","slim fit","running","hiking","office"];
function stems(text: string) {
  return (text.match(/\S+/g) || [])
    .map((w) => w.replace(/^\W+|\W+$/g, "").toLowerCase())
    .filter(Boolean)
    .map((w) => w.replace(/['']s$/i, "").replace(/(?<=[^\W\d_][^\W\d_][^s])s$/i, ""));
}
export function openingCut(text: string) {
  const words = text.match(/\S+/g) || [];
  const byWords = words.length > OPENING_WORDS ? text.indexOf(words[OPENING_WORDS-1]) + words[OPENING_WORDS-1].length : text.length;
  return Math.min(byWords, OPENING_CHARS);
}
export function checkDescriptionOpening(description: string, productName = "", brand = "") {
  const text = (description||"").replace(/\s+/g," ").trim();
  const opening = text.slice(0, openingCut(text));
  const typeWords = stems(productName).filter(w => w && !stems(brand).includes(w) && !["the","a","for"].includes(w) && !/\d/.test(w));
  const openingStems = new Set(stems(opening));
  const named = typeWords.filter(w => openingStems.has(w)).length;
  const namesType = !typeWords.length ? null : named >= Math.ceil(typeWords.length/2);
  const attributes: string[] = [];
  for (const m of opening.matchAll(MEASURE)) attributes.push(m[0].trim());
  for (const t of TERMS) if (opening.toLowerCase().includes(t) && !attributes.includes(t)) attributes.push(t);
  return { opening, names_type: namesType, namesType, attributes, passes: namesType !== false && attributes.length >= MIN_ATTR };
}
