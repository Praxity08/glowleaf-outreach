// Glowleaf brand identity. Assumed (the brief gives none): a playful skincare brand for
// Gen Z and young millennials that grows through creators, so the identity leans fun,
// honest and social-first.

export const IDENTITY = {
  name: "glowleaf",
  tagline: "Glow, unfiltered.",
  oneLiner: "Playful, honest skincare for people who'd rather show their real skin than a filter.",
  audience:
    "Gen Z and young millennials (18–28) in Indian metros who discover products on Reels and Stories, read the ingredient list, and trust creators over ads.",
  why: "Influencer marketing is the brand's main channel, so Glowleaf has to sound like someone creators actually want to work with: upbeat, quick and straight about money.",
  personality: [
    { trait: "Playful", not: "childish", yes: "“Your skin barrier called. It wants niacinamide.”", no: "“OMG bestie ur skin is gonna be SO glowy!!!”", bg: "#E3F8B8", rot: "-1deg" },
    { trait: "Honest", not: "preachy", yes: "“It won't fix everything. It will calm redness.”", no: "“You should really know better than to skip SPF.”", bg: "#EEE7FF", rot: "1deg" },
    { trait: "Warm", not: "gushing", yes: "“Thanks for trying it. Tell us what you think.”", no: "“We are SO incredibly grateful for you, queen!”", bg: "#FFF0C2", rot: "-.5deg" },
    { trait: "Confident", not: "pushy", yes: "“₹14,000 is our best. No pressure either way.”", no: "“Last chance! Reply today or lose this deal.”", bg: "#FFE3D9", rot: "1.2deg" },
  ],
  sound: [
    { yes: "Hey Riya! Want in on the Glow Serum Launch?", no: "Dear Influencer, we are pleased to invite you…" },
    { yes: "We can go up to ₹14,000. That's our best and final offer.", no: "Kindly revert ASAP with your best rate." },
    { yes: "Totally understand. We'll keep you in mind for future drops.", no: "Per my last email, please confirm." },
    { yes: "Nothing was sent. Here's what to fix.", no: "Oops! Something went wrong :(" },
  ],
};

export const STATUS_COLOURS = [
  { key: "CONFIRMED", label: "Confirmed", bg: "#E3F8B8", fg: "#0A5C38" },
  { key: "AWAITING_REPLY", label: "Waiting", bg: "#EEE7FF", fg: "#4B36A8" },
  { key: "ESCALATED", label: "Escalated", bg: "#FFF0C2", fg: "#7A5300" },
  { key: "DECLINED", label: "Declined", bg: "#FFE3D9", fg: "#A3381B" },
  { key: "NO_RESPONSE", label: "No response", bg: "#EEEAE3", fg: "#4D4A45" },
];

function lum(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, e.g. "5.4:1". */
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)];
  return `${((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(1)}:1`;
}

export type Swatch = { name: string; hex: string; role: string; textOn: "ink" | "white"; contrast: string };

export const PALETTE: Swatch[] = [
  { name: "Leaf", hex: "#0B7A4B", role: "Primary: buttons, links, the logo leaf", textOn: "white", contrast: "5.4:1 with white" },
  { name: "Lime Glow", hex: "#C8F169", role: "Signature highlight: the glow behind the logo, confirmed deals", textOn: "ink", contrast: "12.8:1 with Ink" },
  { name: "Peach Fizz", hex: "#FF8F6B", role: "Accent: sparkles, stickers, decoration only (never text)", textOn: "ink", contrast: "7.4:1 with Ink" },
  { name: "Lilac Dew", hex: "#CDB8FF", role: "Secondary accent: in-progress states, soft highlights", textOn: "ink", contrast: "9.4:1 with Ink" },
  { name: "Sunbeam", hex: "#FFD25A", role: "Attention: escalations and anything that needs the manager", textOn: "ink", contrast: "11.5:1 with Ink" },
  { name: "Cream", hex: "#FFF8EE", role: "Background: warm, like skin in daylight, not clinical white", textOn: "ink", contrast: "15.7:1 with Ink" },
  { name: "Ink", hex: "#17211B", role: "Text: a green-black, softer than pure black", textOn: "white", contrast: "15.7:1 on Cream" },
  { name: "Moss", hex: "#5B6B61", role: "Secondary text and labels", textOn: "white", contrast: "5.4:1 on Cream" },
];

export const TYPE = {
  display: { family: "Bricolage Grotesque", use: "Headlines and the wordmark: chunky, friendly, a little quirky." },
  body: { family: "DM Sans", use: "Everything else: round, clean and easy to read at small sizes." },
};
