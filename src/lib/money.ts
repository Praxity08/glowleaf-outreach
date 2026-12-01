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

/**
 * Pulls money amounts out of a free-text reply. Skips audience counts ("200k followers"),
 * years and small numbers like "2 stories".
 */
export function extractAmounts(text: string, opts: { allowSmall?: boolean } = {}): number[] {
  const out: number[] = [];
  const re =
    /(₹|rs\.?|inr|rupees)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|lac|lacs)?\b(\s*(?:rupees|rs|inr|\/-))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [full, currency, digits, suffix, trailingCurrency] = m;
    const after = text.slice(m.index + full.length);
    if (AUDIENCE_WORDS.test(after)) continue;
    // skip pieces of dates like 2026-12-15 or 15/12
    const before = text.slice(Math.max(0, m.index - 1), m.index);
    if (/[-/]/.test(before) || /^[-/]\d/.test(after)) continue;
    let n = Number(digits.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    const s = suffix?.toLowerCase();
    if (s === "k" || s === "thousand") n *= 1_000;
    else if (s && s.startsWith("l")) n *= 100_000;
    const hasMoneyMarker = Boolean(currency || s || trailingCurrency);
    if (!hasMoneyMarker) {
      if (!opts.allowSmall && n < 1000) continue;
      if (Number.isInteger(n) && n >= 1900 && n <= 2100 && digits.length === 4) continue; // a year
    }
    out.push(Math.round(n));
  }
  return out;
}

/** "12000" style formatting used in the summary lines. */
export function formatFeePlain(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** "₹12,000" style formatting used in email bodies. */
export function formatFeeINR(n: number): string {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
