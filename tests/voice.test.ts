import { describe, expect, it } from "vitest";
import * as E from "../src/lib/emails";
import { buildInvitations, voiceOf } from "../src/lib/engine";
import { applySwaps, DEFAULT_VOICE, lintEmail, sanitizeVoice } from "../src/lib/voice";
import { rejectReason, writeInVoice } from "../src/lib/writer";

const [inv] = buildInvitations(
  [{ id: "C001", name: "Riya Kapoor", email: "riya@example.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 }],
  [{ inviteId: "INV-001", creatorId: "C001", campaign: "Glow Serum Launch", product: "", deliverables: "1 Reel", deadline: "2027-01-15", managerEmail: "m@example.com" }],
  Date.now(),
);

const allTemplates = (v = DEFAULT_VOICE) => [
  E.offerEmail(inv, v),
  E.reminderEmail(inv, v),
  E.counterEmail({ ...inv, currentOffer: 14000 }, 18000, v),
  E.clarifyEmail(inv, v),
  E.confirmEmail(inv, 12000, v),
  E.finalNoEmail(inv, v),
  E.closeEmail(inv, "declined", v),
  E.closeEmail(inv, "unclear", v),
  E.escalationHoldEmail(inv, ["Exclusivity"], v),
];

describe("voice guide", () => {
  it("every creator template passes the default voice check", () => {
    for (const d of allTemplates()) expect(lintEmail(d.parts!, DEFAULT_VOICE), d.body).toEqual([]);
  });

  it("every creator email uses the same greeting, sign-off and subject pattern", () => {
    for (const d of allTemplates()) {
      expect(d.body.startsWith("Hey Riya!")).toBe(true);
      expect(d.body.endsWith("Stay glowy,\nTeam Glowleaf")).toBe(true);
      expect(d.subject.startsWith("[INV-001]")).toBe(true);
    }
  });

  it("applies the edited sign-off, name and word swaps to every email", () => {
    const v = sanitizeVoice({ ...DEFAULT_VOICE, signOff: "With love,", senderName: "Anaya at Glowleaf", swaps: "you're in => you're confirmed" });
    const offer = E.offerEmail(inv, v);
    expect(offer.body).toContain("you're confirmed");
    expect(offer.body.endsWith("With love,\nAnaya at Glowleaf")).toBe(true);
    expect(applySwaps("Kindly revert", DEFAULT_VOICE)).toBe("Please reply");
  });

  it("flags avoided phrases, too many exclamations, emojis and length", () => {
    const parts = { ...E.offerEmail(inv).parts!, opening: "Kindly revert ASAP!! 🎉🎉 " + "word ".repeat(130) };
    const issues = lintEmail(parts, DEFAULT_VOICE).join("\n");
    expect(issues).toMatch(/"kindly"/);
    expect(issues).toMatch(/"asap"/);
    expect(issues).toMatch(/exclamation/);
    expect(issues).toMatch(/emoji/);
    expect(issues).toMatch(/Too long/);
  });

  it("keeps fees in the fixed details block, outside the reach of AI", () => {
    const d = E.counterEmail({ ...inv, currentOffer: 14000 }, 18000);
    expect(d.parts!.facts).toContain("Fee: ₹14,000");
    const rewritten = E.withProse(d, "New opening.", "New closing.", DEFAULT_VOICE);
    expect(rewritten.body).toContain("Fee: ₹14,000");
    expect(rewritten.body).toContain("New opening.");
  });

  it("rejects AI drafts that add numbers, money, greetings or deal-changing words", () => {
    expect(rejectReason("counter", "We can do fifteen thousand rupees.", "Reply yes.")).toMatch(/money/);
    expect(rejectReason("offer", "We can pay 12000.", "Reply yes.")).toMatch(/numbers/);
    expect(rejectReason("counter", "This is flexible if you need.", "Reply yes.")).toMatch(/changes the deal/);
    expect(rejectReason("escalation_hold", "Sure, exclusivity is approved.", "Thanks.")).toMatch(/changes the deal/);
    expect(rejectReason("offer", "Hi Riya, lovely work.", "Reply yes.")).toMatch(/greeting/);
    expect(rejectReason("offer", "Hey Riya, lovely work.", "Reply yes.")).toMatch(/greeting/);
    expect(rejectReason("offer", "Your skincare routines are lovely.", "Just reply yes and we'll lock it in.")).toBeNull();
  });

  it("falls back to the template when AI is off", async () => {
    const d = E.offerEmail(inv);
    const w = await writeInVoice("offer", inv, d, DEFAULT_VOICE, { allowAi: true });
    expect(w.voice.source).toBe("template");
    expect(w.draft.body).toBe(d.body);
  });

  it("matches the youth-first identity: playful greeting, one emoji max", () => {
    const offer = E.offerEmail(inv);
    expect((offer.body.match(/\p{Extended_Pictographic}/gu) ?? []).length).toBeLessThanOrEqual(DEFAULT_VOICE.maxEmojis);
    expect(DEFAULT_VOICE.avoid).toContain("slay");
    expect(lintEmail({ ...offer.parts!, closing: "Slay! You're in 🌿🌿" }, DEFAULT_VOICE).join(" ")).toMatch(/slay.*|emoji/);
  });

  it("sanitises broken guide input back to safe defaults", () => {
    const v = sanitizeVoice({ maxWords: "lots", maxExclamations: 99, principles: [], senderName: "" });
    expect(v.maxWords).toBe(DEFAULT_VOICE.maxWords);
    expect(v.maxExclamations).toBe(5);
    expect(v.principles).toEqual(DEFAULT_VOICE.principles);
    expect(v.senderName).toBe(DEFAULT_VOICE.senderName);
  });

  it("still writes emails for campaigns saved with an older voice guide (no greeting field)", () => {
    const { greeting: _drop, ...old } = DEFAULT_VOICE;
    void _drop;
    const v = voiceOf({ voice: old } as unknown as Parameters<typeof voiceOf>[0]);
    expect(E.reminderEmail(inv, v).body.startsWith("Hey Riya!")).toBe(true);
  });
});
