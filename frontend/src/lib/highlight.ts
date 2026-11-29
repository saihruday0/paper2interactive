/**
 * Locate a source quote inside a section's text so the reader can highlight it.
 * The quote comes from the parser, so matching only has to tolerate whitespace
 * differences between the page text and the section text.
 */

export interface HighlightParts {
  before: string;
  match: string;
  after: string;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function splitByQuote(text: string, quote: string): HighlightParts | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const pattern = new RegExp(words.map(escapeRegExp).join("\\s+"), "i");
  const m = pattern.exec(text);
  if (!m) return null;
  return {
    before: text.slice(0, m.index),
    match: m[0],
    after: text.slice(m.index + m[0].length),
  };
}
