// The Glowleaf voice guide (playful, youth-first; see brand.ts): how every creator-facing email should sound, plus a checker
// that runs on every email before it goes out. Manager emails (escalations, summary,
// file errors) stay plain and fixed-format on purpose.

export type VoiceGuide = {
  senderName: string;
  signOff: string;
  /** Greeting line; {first} is replaced with the creator's first name. */
  greeting: string;
  persona: string;
  principles: string[];
  avoid: string[];
  swaps: { from: string; to: string }[];
  maxWords: number;
  maxExclamations: number;
  maxEmojis: number;
  aiWriting: boolean;
  updatedAt: number | null;
};

export const DEFAULT_VOICE: VoiceGuide = {
  senderName: "Team Glowleaf",
  signOff: "Stay glowy",
  greeting: "Hey {first}!",
  persona:
    "We sound like Glowleaf's partnerships lead messaging a creator they're genuinely a fan of: upbeat, quick and real. Playful, never childish. Honest about money, never pushy. Glow, unfiltered.",
  principles: [
    "Lead with the creator: say what we love about their niche before the ask.",
    "One email, one ask. Make the next step obvious.",
    "Short, punchy sentences. Talk like a person, not a press release.",
    "Playful is good; try-hard slang is not.",
    "Straight talk on money: state the fee plainly. When it's our limit, say so once, kindly, with no haggling language.",
    "No pressure: no fake urgency, no guilt, no 'last chance'.",
    "At most one emoji, only where it adds warmth, and at most two exclamation marks.",
    "Never promise anything the brief doesn't cover (exclusivity, ad usage, extra deliverables, payment dates).",
    "Always say thanks, especially when it's a no.",
  ],
  avoid: [
    "kindly",
    "do the needful",
    "revert",
    "as per",
    "asap",
    "synergy",
    "leverage",
    "valued partner",
    "dear sir",
    "dear madam",
    "hope this email finds you well",
    "touch base",
    "circle back",
    "last chance",
    "act now",
    "limited time",
    "guaranteed",
    "go viral",
    "slay",
    "on fleek",
    "yolo",
    "bae",
    "no cap",
    "bestie",
  ],
  swaps: [
    { from: "revert", to: "reply" },
    { from: "kindly", to: "please" },
    { from: "utilize", to: "use" },
    { from: "collaboration opportunity", to: "collab" },
  ],
  maxWords: 110,
  maxExclamations: 2,
  maxEmojis: 1,
  aiWriting: true,
  updatedAt: null,
};

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
const lines = (v: unknown, max: number, len: number): string[] => {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [];
  return arr.map((x) => clip(x, len)).filter(Boolean).slice(0, max);
};

/** Cleans a guide coming from the editor. Anything missing or broken falls back to the default. */
export function sanitizeVoice(input: unknown): VoiceGuide {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const swapsIn = Array.isArray(v.swaps)
    ? v.swaps
    : typeof v.swaps === "string"
      ? v.swaps.split("\n").map((l) => {
          const [from, to] = l.split(/=>|→|->/);
          return { from, to };
        })
      : DEFAULT_VOICE.swaps;
  const swaps = (swapsIn as { from?: unknown; to?: unknown }[])
    .map((s) => ({ from: clip(s?.from, 60).toLowerCase(), to: clip(s?.to, 60) }))
    .filter((s) => s.from && s.to && s.from !== s.to.toLowerCase())
    .slice(0, 30);
  const num = (x: unknown, d: number, lo: number, hi: number) => {
    const n = Number(x);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
  };
  const principles = lines(v.principles, 15, 240);
  return {
    senderName: clip(v.senderName, 60) || DEFAULT_VOICE.senderName,
    signOff: clip(v.signOff, 40).replace(/,$/, "") || DEFAULT_VOICE.signOff,
    greeting: clip(v.greeting, 60) || DEFAULT_VOICE.greeting,
    persona: clip(v.persona, 600) || DEFAULT_VOICE.persona,
    principles: principles.length ? principles : DEFAULT_VOICE.principles,
    avoid: lines(v.avoid, 60, 60).map((a) => a.toLowerCase()),
    swaps,
    maxWords: num(v.maxWords, DEFAULT_VOICE.maxWords, 40, 400),
    maxExclamations: num(v.maxExclamations, DEFAULT_VOICE.maxExclamations, 0, 5),
    maxEmojis: num(v.maxEmojis, DEFAULT_VOICE.maxEmojis, 0, 3),
    aiWriting: typeof v.aiWriting === "boolean" ? v.aiWriting : DEFAULT_VOICE.aiWriting,
    updatedAt: Date.now(),
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phraseRe = (p: string) => new RegExp(`(^|[^a-z])${escapeRe(p)}(?=[^a-z]|$)`, "i");

/** Applies the guide's word swaps, keeping a leading capital. */
export function applySwaps(text: string, guide: VoiceGuide): string {
  let out = text;
  for (const s of guide.swaps) {
    out = out.replace(new RegExp(`(^|[^A-Za-z])(${escapeRe(s.from)})(?=[^A-Za-z]|$)`, "gi"), (_m, pre: string, word: string) => {
      const to = word[0] === word[0].toUpperCase() ? s.to[0].toUpperCase() + s.to.slice(1) : s.to;
      return pre + to;
    });
  }
  return out;
}

/** The parts of a creator email. Only `opening` and `closing` are ever written by AI. */
export type EmailParts = {
  greeting: string;
  opening: string;
  facts: string; // fixed details block (fee, deliverables, deadline) — never rewritten
  closing: string;
  signature: string;
};

export function assemble(p: EmailParts): string {
  return [p.greeting, p.opening, p.facts, p.closing, p.signature].filter((x) => x.trim()).join("\n\n");
}

/** Fills the greeting template with the creator's first name. */
export function greetingFor(guide: VoiceGuide, firstName: string): string {
  return guide.greeting.includes("{first}") ? guide.greeting.replace(/\{first\}/g, firstName) : `${guide.greeting} ${firstName},`;
}

export const wordCount = (s: string) => (s.match(/[A-Za-z0-9₹'’-]+/g) ?? []).length;

/** Checks an email against the guide. Returns human-readable problems (empty = on-voice). */
export function lintEmail(p: EmailParts, guide: VoiceGuide): string[] {
  const issues: string[] = [];
  const prose = `${p.opening}\n${p.closing}`;
  const full = assemble(p);
  for (const a of guide.avoid) if (a && phraseRe(a).test(full)) issues.push(`Uses an avoided phrase: "${a}"`);
  const words = wordCount(prose);
  if (words > guide.maxWords) issues.push(`Too long: ${words} words (guide allows ${guide.maxWords} outside the details block)`);
  const bangs = (full.match(/!/g) ?? []).length;
  if (bangs > guide.maxExclamations) issues.push(`${bangs} exclamation marks (guide allows ${guide.maxExclamations})`);
  const emojis = (full.match(/\p{Extended_Pictographic}/gu) ?? []).length;
  if (emojis > guide.maxEmojis) issues.push(`${emojis} emoji (guide allows ${guide.maxEmojis})`);
  if (/\b[A-Z]{4,}\b/.test(prose.replace(/\bINV-\w+|\bINR\b/g, ""))) issues.push("Shouts in capitals");
  if (!p.greeting.trim()) issues.push("Missing greeting");
  if (!p.signature.includes(guide.senderName)) issues.push("Missing the guide's sign-off");
  return issues;
}
