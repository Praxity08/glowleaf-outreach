// Tricky creator replies found while stress-testing whole conversations. Each row is a real
// failure that was fixed (or a near-miss worth pinning down), read by the rule-based reader that
// runs whenever the AI is slow or down. "escalate" means a person must review it.
import { describe, expect, it } from "vitest";
import { classifyWithRules, type ReplyContext } from "../src/lib/classify";
import { extractAmounts } from "../src/lib/money";

const offer: ReplyContext = { creatorName: "Riya", deliverables: "1 Reel and 2 Stories", campaign: "Glow Serum Launch", product: "Glow Serum", deadline: "2026-12-20", currentOffer: 10000, stage: "OFFER" };
const counter: ReplyContext = { ...offer, currentOffer: 14000, stage: "COUNTER" };

type Row = [text: string, intent: string, fee: number | null, escalate: boolean, ctx?: ReplyContext];
const rows: Row[] = [
  // a yes or a fee followed by a question is still a yes / a fee
  ["I'm in! When do I get paid?", "accept", null, false],
  ["13k works, can you confirm by tomorrow?", "propose_fee", 13000, false],
  ["Wait, is it 10k for all three pieces? Then yes", "accept", null, false],
  ["No, 10k doesn't work for me. 16k?", "propose_fee", 16000, false],
  ["Somewhere between 12 and 13k?", "propose_fee", 12000, false],
  // amounts in odd formats, and numbers that aren't fees
  ["I can do 12.5k?", "propose_fee", 12500, false],
  ["₹ 12,500/- works for me", "propose_fee", 12500, false],
  ["Rs. 11000 only", "propose_fee", 11000, false],
  ["Not 10k, 12k", "propose_fee", 12000, false],
  ["12-15k depending on the edit", "propose_fee", 12000, false],
  ["Yes! Call me on +91 98765 43210", "accept", null, false],
  ["Yes, count me in!\n\nThanks,\nRiya Kapoor | Creator\n+91 98765 43210\n221B, Bandra West, Mumbai 400050", "accept", null, false],
  ["Another brand paid me 25k for the same thing, but for you I'll do 13k", "propose_fee", 13000, false],
  ["I'll do it for 12k. Actually, make it 11k", "propose_fee", 11000, false],
  // short, slangy, Hinglish
  ["👍", "accept", null, false],
  ["Lol no", "decline", null, false],
  ["haan kar lenge, 12k chalega", "propose_fee", 12000, false],
  ["10k is a bit low but ok", "propose_fee", 10000, false], // our own offer: confirmed at 10k
  ["10k is too low for me", "unclear", null, false],
  ["Just give me your max", "unclear", null, false],
  ["I am out of office until Dec 10 with limited access to email.", "unclear", null, false],
  ["yes. no. wait. let me think", "unclear", null, false],
  // after our counter at the max
  ["14k is your best? then no", "decline", null, false, counter],
  ["Your max is 14k? ok fine", "accept", null, false, counter],
  ["nope\n\nOn Mon, 1 Dec 2026, Glowleaf wrote:\n> The most we can do is ₹14,000.", "decline", null, false, counter],
  // negated asks are not asks
  ["I don't need exclusivity, 12k is fine", "propose_fee", 12000, false],
  ["No exclusivity please, 12k", "propose_fee", 12000, false],
  ["Yes! No need to run it as an ad, I'm happy with organic", "accept", null, false],
  // changes to the brief go to a person
  ["I can't do it without exclusivity", "*", null, true],
  ["Happy to do 1 reel, 2 stories and a bonus TikTok for 14k", "*", null, true],
  ["I'd do it for 10,000 if you add a second reel", "*", null, true],
  ["Yes but 2 reels instead of 1", "*", null, true],
  ["I'm travelling, can we push the deadline to Jan 5?", "*", null, true],
  ["14k fine but I'd post a week later", "*", null, true],
  ["Yes! Can I post it on YouTube too?", "*", null, true],
  ["I charge 12k + GST", "*", null, true],
  ["Okay, can I get half upfront?", "*", null, true],
  ["I'll do it for free if I can keep the products", "*", null, true],
  // restating the brief is not a change
  ["Yes, I'll do 1 reel & 2 stories", "accept", null, false],
  ["Sure — 1 Reel + 2 Stories, ₹12k", "propose_fee", 12000, false],
  ["Yes! I watch a lot of YouTube reviews of your serum", "accept", null, false],
  // round 5
  ["Hi! Before I say yes — what's the product, when's the deadline, and is 10k for all deliverables?", "unclear", null, false],
  ["Yes, can you send the brief?", "accept", null, false],
  ["Can we hop on a quick call to discuss?", "*", null, true],
  ["ok 14k but payment within 7 days of posting?", "*", null, true, counter],
  ["fine.", "accept", null, false, counter],
  ["हाँ, मैं करूँगी", "accept", null, false],
];

describe("tricky creator replies (rule-based reader)", () => {
  it.each(rows)("%s", (text, intent, fee, escalate, ctx = offer) => {
    const k = classifyWithRules(text, ctx);
    if (intent !== "*") expect(k.intent).toBe(intent);
    if (fee !== null) expect(k.fee).toBe(fee);
    expect(k.extraRequests.length > 0).toBe(escalate);
  });
});

describe("amounts", () => {
  it.each([
    ["12.5k", [12500]],
    ["1.2 lakh", [120000]],
    ["between 12 and 13k", [12000]],
    ["+91 98765 43210", []],
  ] as const)("%s", (text, want) => expect(extractAmounts(text)).toEqual(want));
});
