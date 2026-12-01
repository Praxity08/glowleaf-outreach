import { describe, expect, it } from "vitest";
import { classifyWithRules, stripQuoted } from "../src/lib/classify";
import { applyReply, applyTimers, buildInvitations, maybeSummary } from "../src/lib/engine";
import { STANDARD_TIMING } from "../src/lib/config";
import { extractAmounts } from "../src/lib/money";
import { parseRoster } from "../src/lib/roster";
import type { Campaign, Classification } from "../src/lib/types";
import { CREATORS, INVITES, workbook } from "./helpers";

function campaign(): Campaign {
  const r = parseRoster(workbook({ Creators: CREATORS, Invitations: INVITES }));
  const now = Date.now();
  return {
    id: "t",
    createdAt: now,
    fileName: "t.xlsx",
    title: "t",
    status: "ACTIVE",
    speed: "standard",
    scripted: false,
    emailMode: "sandbox",
    clockOffsetMs: 0,
    timing: STANDARD_TIMING,
    managerEmails: ["manager@example.com"],
    invitations: buildInvitations(r.creators, r.invitations, now),
    emails: [],
    issues: [],
    log: [],
    summarySentAt: null,
    summaryText: null,
    completedAt: null,
    version: 0,
  };
}
const cls = (p: Partial<Classification>): Classification => ({ intent: "unclear", fee: null, extraRequests: [], summary: "", source: "rules", ...p });

describe("fee rules", () => {
  it("confirms a yes at the standard fee", () => {
    const c = campaign();
    const inv = c.invitations[0];
    const out = applyReply(c, inv, "yes", cls({ intent: "accept" }));
    expect(inv).toMatchObject({ status: "CONFIRMED", agreedFee: 10000 });
    expect(out.map((o) => o.kind)).toEqual(["confirm"]);
    expect(out[0].draft.subject.startsWith("[INV-001]")).toBe(true);
  });

  it("agrees to an ask between standard and max", () => {
    const c = campaign();
    const inv = c.invitations[0];
    applyReply(c, inv, "13k", cls({ intent: "propose_fee", fee: 13000 }));
    expect(inv).toMatchObject({ status: "CONFIRMED", agreedFee: 13000 });
  });

  it("agrees to an ask exactly at max", () => {
    const c = campaign();
    applyReply(c, c.invitations[0], "14000", cls({ intent: "propose_fee", fee: 14000 }));
    expect(c.invitations[0]).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });

  it("counters once at max, then confirms a yes at max", () => {
    const c = campaign();
    const inv = c.invitations[0];
    const out = applyReply(c, inv, "20k", cls({ intent: "propose_fee", fee: 20000 }));
    expect(out.map((o) => o.kind)).toEqual(["counter"]);
    expect(out[0].draft.body).toContain("₹14,000");
    expect(inv).toMatchObject({ status: "AWAITING_REPLY", currentOffer: 14000, counterSent: true });
    applyReply(c, inv, "ok fine", cls({ intent: "accept" }));
    expect(inv).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });

  it("never goes beyond max: a second high ask is a polite no", () => {
    const c = campaign();
    const inv = c.invitations[0];
    applyReply(c, inv, "20k", cls({ intent: "propose_fee", fee: 20000 }));
    const out = applyReply(c, inv, "I have 500k followers, 16k minimum", cls({ intent: "propose_fee", fee: 16000 }));
    expect(inv).toMatchObject({ status: "DECLINED", agreedFee: null });
    expect(out.map((o) => o.kind)).toEqual(["decline"]);
  });

  it("escalates exclusivity / usage rights without agreeing or refusing", () => {
    const c = campaign();
    const inv = c.invitations[1];
    const out = applyReply(c, inv, "Yes if I get usage rights", cls({ intent: "accept", extraRequests: ["Rights to reuse content in ads"] }));
    expect(inv.status).toBe("ESCALATED");
    expect(inv.agreedFee).toBeNull();
    const esc = out.find((o) => o.kind === "escalation")!;
    expect(esc.draft.subject).toBe("ESCALATION [INV-002]");
    expect(esc.draft.to).toEqual(["manager@example.com"]);
  });

  it("asks once for clarification, then treats unclear as no", () => {
    const c = campaign();
    const inv = c.invitations[2];
    expect(applyReply(c, inv, "hmm", cls({})).map((o) => o.kind)).toEqual(["clarify"]);
    expect(inv.status).toBe("AWAITING_REPLY");
    applyReply(c, inv, "hmm again", cls({}));
    expect(inv.status).toBe("DECLINED");
  });

  it("never emails a creator again after an opt-out", () => {
    const c = campaign();
    const inv = c.invitations[3];
    expect(applyReply(c, inv, "stop emailing me", cls({ intent: "unsubscribe" }))).toEqual([]);
    expect(inv).toMatchObject({ status: "DECLINED", optedOut: true });
    expect(applyReply(c, inv, "actually yes", cls({ intent: "accept" }))).toEqual([]);
    c.clockOffsetMs = 10 * 3600_000;
    expect(applyTimers(c).filter((o) => o.inviteId === "INV-004")).toEqual([]);
  });
});

describe("timers and summary", () => {
  it("sends one reminder, then NO_RESPONSE, then a summary in the brief's format", () => {
    const c = campaign();
    applyReply(c, c.invitations[0], "", cls({ intent: "propose_fee", fee: 12000 }));
    applyReply(c, c.invitations[1], "", cls({ intent: "decline" }));
    applyReply(c, c.invitations[3], "", cls({ intent: "accept", extraRequests: ["Exclusivity"] }));

    c.clockOffsetMs = STANDARD_TIMING.reminderAfterMs + 1;
    expect(applyTimers(c).map((o) => `${o.kind}:${o.inviteId}`)).toEqual(["reminder:INV-003"]);
    expect(applyTimers(c)).toEqual([]); // only one reminder
    expect(maybeSummary(c)).toEqual([]);

    c.clockOffsetMs += STANDARD_TIMING.noResponseAfterMs + 1;
    applyTimers(c);
    expect(c.invitations[2].status).toBe("NO_RESPONSE");
    const [s] = maybeSummary(c);
    expect(s.draft.subject).toBe("Creator outreach summary");
    expect(s.draft.body).toBe(["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].join("\n"));
    expect(maybeSummary(c)).toEqual([]); // exactly once
  });

  it("closes everything by the two-hour cut-off", () => {
    const c = campaign();
    c.clockOffsetMs = STANDARD_TIMING.hardStopMs + 1;
    applyTimers(c);
    expect(c.invitations.every((i) => i.status === "NO_RESPONSE")).toBe(true);
    expect(STANDARD_TIMING.hardStopMs).toBeLessThan(2 * 3600_000);
  });
});

describe("rule-based reply reader", () => {
  const ctx = { creatorName: "Riya", deliverables: "1 Reel and 2 Stories", campaign: "x", product: "", deadline: "", currentOffer: 10000, stage: "OFFER" as const };
  const read = (t: string) => classifyWithRules(t, ctx);

  it.each([
    ["Yes, happy to do it!", "accept", null],
    ["Sounds good, count me in", "accept", null],
    ["I'd do it for 15k", "propose_fee", 15000],
    ["My rate is ₹18,000 for this.", "propose_fee", 18000],
    ["I have 200k followers so I charge 20,000", "propose_fee", 20000],
    ["Not interested, thanks", "decline", null],
    ["Please stop emailing me", "unsubscribe", null],
    ["Hmm, maybe. Let me think about it", "unclear", null],
    ["What's the deadline again?", "unclear", null],
    // Fee questions that ask for an amount are proposals, not unclear replies.
    ["Thanks so much! For 1 Reel and 2 Stories my usual rate is ₹18,000 though. Could you do 18k?", "propose_fee", 18000],
    ["How about 15k?", "propose_fee", 15000],
    ["Can you make it ₹16,000?", "propose_fee", 16000],
    ["Would 12k work for you?", "propose_fee", 12000],
    ["Is that ₹10,000 per post or in total?", "unclear", null],
    ["Maybe 15k? Let me think about it", "unclear", null],
  ])("%s -> %s", (t, intent, fee) => {
    const r = read(t);
    expect(r.intent).toBe(intent);
    expect(r.fee).toBe(fee);
  });

  it("spots exclusivity and ad-usage asks unless the brief covers them", () => {
    expect(read("Yes, but I'd want exclusivity").extraRequests).toEqual(["Exclusivity"]);
    expect(read("Sure! Can you run my reel as paid ads?").extraRequests).toEqual(["Rights to reuse content in ads"]);
    expect(classifyWithRules("Do you want usage rights?", { ...ctx, deliverables: "1 Reel incl. 30-day usage rights" }).extraRequests).toEqual([]);
  });

  it("ignores dates, follower counts and quoted text", () => {
    expect(extractAmounts("Deadline 2027-12-15, I have 300k followers and 2 reels")).toEqual([]);
    expect(stripQuoted("Yes!\n\nOn Mon, 1 Dec 2026 at 10:00 Glowleaf wrote:\n> Fee: 10000")).toBe("Yes!");
  });
});

describe("fast timers", () => {
  it("give a person minutes, not seconds, when real emails are sent", async () => {
    const { timingFor } = await import("../src/lib/engine");
    expect(timingFor("fast").reminderAfterMs).toBe(30_000);
    expect(timingFor("fast", true).reminderAfterMs).toBe(3 * 60_000);
    expect(timingFor("fast", true).hardStopMs).toBeLessThanOrEqual(15 * 60_000);
    expect(timingFor("standard", true)).toEqual(timingFor("standard"));
  });
});

describe("changes to the brief go to a person, never get auto-agreed", () => {
  const brief = "3 reels 4 stories";
  const ctx = { creatorName: "Parth", deliverables: brief, campaign: "BluGreenBum", product: "", deadline: "2026-12-15", currentOffer: 20000, stage: "COUNTER" as const };
  const read = (t: string, c = ctx) => classifyWithRules(t, c);

  it("escalates the real reply that was wrongly confirmed: same max fee, fewer deliverables", () => {
    const reply = "Hey,\n\nfor ₹20,000 we can do 2 reels 2 stories.\nIf that works out for you guys we can go ahead.\n\nPlease do lmk whatever works best.\nThank you";
    const r = read(reply);
    expect(r.extraRequests).toContain("Changes to the deliverables");

    // Through the engine: escalated, nothing confirmed, creator told to wait, manager told.
    const c = campaign();
    const inv = c.invitations[0];
    inv.deliverables = brief;
    const out = applyReply(c, inv, reply, r);
    expect(inv.status).toBe("ESCALATED");
    expect(inv.agreedFee).toBeNull();
    expect(out.map((o) => o.kind).sort()).toEqual(["escalation", "escalation_hold"]);
    expect(out.find((o) => o.kind === "escalation")!.draft.subject).toBe(`ESCALATION [${inv.inviteId}]`);
    expect(out.find((o) => o.kind === "escalation_hold")!.draft.body).toMatch(/brand manager/);
  });

  it.each([
    "I can only do 1 reel for 15k",
    "Instead of the stories I'd do 2 static posts, 15000",
    "15k but I'll skip the stories",
    "Happy at 12k for 3 reels, 4 stories and 1 YouTube short",
    "12k works, but can we extend the deadline by a week?",
    "15000 is fine but I need a few more days to post",
    "Okay 14k, with 50% upfront please",
  ])("escalates: %s", (t) => {
    expect(read(t).extraRequests.length).toBeGreaterThan(0);
  });

  it.each([
    ["My fee for 3 reels, 4 stories is ₹40,000.", "propose_fee", 40000],
    ["Yes, 3 reels and 4 stories works!", "accept", null],
    ["Sorry for the delay in replying! 15k works for me", "propose_fee", 15000],
    ["Thanks in advance, my rate is 18k", "propose_fee", 18000],
  ])("does not escalate a plain answer: %s", (t, intent, fee) => {
    const r = read(t);
    expect(r.extraRequests).toEqual([]);
    expect(r.intent).toBe(intent);
    expect(r.fee).toBe(fee);
  });

  it("asks a person when several fees appear and none is clearly the ask", () => {
    const r = read("It's 25k for reels and 18k for stories");
    expect(r.extraRequests).toContain("Several different fees in one message");
  });

  it("still picks the clear ask out of several numbers", () => {
    expect(read("I usually charge 25k but for you I can do 18k").fee).toBe(18000);
    expect(read("I usually charge 25k but for you I can do 18k").extraRequests).toEqual([]);
    expect(read("Your offer of 20k is a bit low, I need 24k", { ...ctx, currentOffer: 20000 }).fee).toBe(24000);
  });
});
