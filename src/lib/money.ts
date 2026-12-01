// Turning messy fee text ("₹15,000", "15k", "1.5 lakh", 12000) into numbers.

/** Parses a single fee cell from the roster. Returns null when it isn't a usable amount. */
export function parseFeeCell(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const amounts = extractAmounts(value, { allowSmall: true });
  if (amounts.length !== 1) {
    const plain = Number(value.replace(/[₹,\s]|rs\.?|inr/gi, ""));
    return Number.isFinite(plain) && value.trim() !== "" && plain >= 0 ? plain : null;
  }
  return amounts[0];
}

const AUDIENCE_WORDS =
  /^\s*(\+\s*)?(followers?|subscribers?|subs|views?|likes?|impressions?|reach|audience|people|fans|accounts|plays|streams|comments?|shares?)\b/i;

const SUFFIX = "k|thousand|l|lakh|lakhs|lac|lacs";
const NUM = "\\d{1,3}(?:,\\d{2,3})+|\\d+(?:\\.\\d+)?";
const CUR = "₹|rs\\.?|inr";

// Phone numbers in signatures ("+91 98765 43210", "9876543210") are never fees.
const PHONE_RE = /\+\d{1,3}[\s-]?\d{4,5}[\s-]?\d{4,6}\b|\b\d{5}[\s-]\d{5}\b|\b[6-9]\d{9}\b|\b(?:ph|phone|mob|mobile|cell|whatsapp|wa)\b[:.\s]*[+\d][\d\s-]{7,}/gi;
// "12-15k", "12k to 16k", "₹10,000 – 12,000": a range counts as its lowest amount.
const RANGE_RE = new RegExp(`(${CUR})?\\s*(${NUM})\\s*(${SUFFIX})?\\s*(?:-|–|—|to)\\s*(${CUR})?\\s*(${NUM})\\s*(${SUFFIX})?\\b`, "gi");

function scale(digits: string, suffix: string | undefined): number {
  let n = Number(digits.replace(/,/g, ""));
  const s = suffix?.toLowerCase();
  if (s === "k" || s === "thousand") n *= 1_000;
  else if (s && s.startsWith("l")) n *= 100_000;
  return n;
}

/**
 * Pulls money amounts out of a free-text reply, in the order they appear. Skips audience
 * counts ("200k followers"), years, dates, phone numbers and small numbers like "2 stories".
 * A range ("12-15k") gives its lowest amount.
 */
export function extractAmounts(text: string, opts: { allowSmall?: boolean } = {}): number[] {
  const found: { at: number; n: number }[] = [];
  const blank = (m: string) => " ".repeat(m.length);
  let t = text.replace(PHONE_RE, blank);
  // "between 12 and 13k" is a range too (same length, so positions stay put).
  t = t.replace(/\b(between\s+[^\s]+\s+)and\b/gi, "$1to ");

  t = t.replace(RANGE_RE, (full, c1, d1, s1, c2, d2, s2, offset: number) => {
    if (!(c1 || s1 || c2 || s2)) return full; // "2026-12-15", "1-2 reels": not money
    const after = t.slice(offset + full.length);
    if (AUDIENCE_WORDS.test(after)) return blank(full);
    const low = scale(d1, s1 || s2);
    if (Number.isFinite(low) && low > 0) found.push({ at: offset, n: Math.round(low) });
    return blank(full);
  });

  const re = new RegExp(`(${CUR}|rupees)?\\s*(${NUM})\\s*(${SUFFIX})?\\b(\\s*(?:rupees|rs|inr|\\/-))?`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const [full, currency, digits, suffix, trailingCurrency] = m;
    const after = t.slice(m.index + full.length);
    if (AUDIENCE_WORDS.test(after)) continue;
    // skip pieces of dates like 2026-12-15 or 15/12
    const before = t.slice(Math.max(0, m.index - 1), m.index);
    if (/[-/]/.test(before) || /^[-/]\d/.test(after)) continue;
    const n = scale(digits, suffix);
    if (!Number.isFinite(n)) continue;
    const hasMoneyMarker = Boolean(currency || suffix || trailingCurrency);
    if (!hasMoneyMarker) {
      if (!opts.allowSmall && n < 1000) continue;
      if (Number.isInteger(n) && n >= 1900 && n <= 2100 && digits.length === 4) continue; // a year
    }
    found.push({ at: m.index, n: Math.round(n) });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.n);
}

/** "12000" style formatting used in the summary lines. */
export function formatFeePlain(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** "₹12,000" style formatting used in email bodies. */
export function formatFeeINR(n: number): string {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
