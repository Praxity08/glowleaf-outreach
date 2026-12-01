import { mkdtempSync } from "fs";
import os from "os";
import path from "path";
import { beforeAll, describe, expect, it } from "vitest";
import { CREATORS, INVITES, workbook } from "./helpers";

beforeAll(() => {
  process.env.GLOWLEAF_DATA_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), "glowleaf-")), "db.json");
  delete process.env.GEMINI_API_KEY;
  delete process.env.GMAIL_USER;
  delete process.env.DATABASE_URL;
});

describe("end to end (sandbox, rule-based reader)", () => {
  it("rejects a bad file and sends nothing to creators", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const inv = [...INVITES, { ...INVITES[0], invite_id: "INV-005", creator_id: "C404" }];
    const res = await createFromUpload("bad.xlsx", workbook({ Creators: CREATORS, Invitations: inv }), "standard");
    expect(res.ok).toBe(false);
    expect(res.campaign.status).toBe("REJECTED");
    expect(res.campaign.emails.map((e) => e.kind)).toEqual(["file_error"]);
    expect(res.campaign.emails[0].to).toEqual(["manager@example.com"]);
  });

  it("runs a scripted file through to the summary", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const replies = [
      { invite_id: "INV-001", reply: "I'd want 20k for this" },
      { invite_id: "INV-001", reply: "Okay, 14k works. Deal." },
      { invite_id: "INV-002", reply: "Not interested, sorry" },
      { invite_id: "INV-004", reply: "Yes! But I'd need exclusivity in the category." },
    ];
    const res = await createFromUpload("ok.xlsx", workbook({ Creators: CREATORS, Invitations: INVITES, Replies: replies }), "standard");
    expect(res.ok).toBe(true);
    const c = res.campaign;
    expect(c.status).toBe("COMPLETE");
    expect(c.summaryText).toBe(["INV-001 | CONFIRMED | 14000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].join("\n"));
    const out = c.emails.filter((e) => e.direction === "out");
    expect(out.filter((e) => e.kind === "reminder").map((e) => e.inviteId)).toEqual(["INV-003"]);
    expect(out.filter((e) => e.kind === "escalation").map((e) => e.subject)).toEqual(["ESCALATION [INV-004]"]);
    const replies1 = c.emails.filter((e) => e.direction === "in" && e.inviteId === "INV-001").map((e) => e.read);
    expect(replies1).toEqual(["propose_fee (20000)", "propose_fee (14000)"]);
    for (const e of out.filter((e) => !["summary", "escalation"].includes(e.kind))) expect(e.subject).toMatch(/^\[INV-00\d\]/);
  });

  it("handles live replies and fast-forward", async () => {
    const { createFromUpload, simulateReply, fastForward } = await import("../src/lib/runner");
    const res = await createFromUpload("live.xlsx", workbook({ Creators: CREATORS, Invitations: INVITES }), "fast");
    expect(res.ok).toBe(true);
    const id = res.campaign.id;
    await simulateReply(id, "INV-001", "yes please");
    await simulateReply(id, "INV-002", "please don't email me again");
    await simulateReply(id, "INV-003", "can you do 25000?");
    let c = await fastForward(id); // reminders
    c = await fastForward(id); // no response / cut-off
    for (let i = 0; i < 5 && c.status === "ACTIVE"; i++) c = await fastForward(id);
    expect(c.status).toBe("COMPLETE");
    const lines = c.summaryText!.split("\n");
    expect(lines[0]).toBe("INV-001 | CONFIRMED | 10000");
    expect(lines[1]).toBe("INV-002 | DECLINED | -");
    expect(lines[3]).toBe("INV-004 | NO_RESPONSE | -");
    expect(c.emails.filter((e) => e.inviteId === "INV-002" && e.direction === "out").map((e) => e.kind)).toEqual(["offer"]);
  });

  it("groups every campaign's emails by creator for the Conversations page", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const { getStore } = await import("../src/lib/store");
    const { buildConversations } = await import("../src/lib/conversations");
    const replies = [{ invite_id: "INV-002", reply: "Not interested, sorry" }];
    await createFromUpload("again.xlsx", workbook({ Creators: CREATORS, Invitations: INVITES, Replies: replies }), "standard");
    const convs = buildConversations(await getStore().recentCampaigns(30));
    const second = convs.find((c) => c.email === CREATORS[1].email)!;
    expect(second.groups.length).toBeGreaterThanOrEqual(2);
    expect(second.groups[0].status).toBe("DECLINED");
    expect(second.received).toBeGreaterThanOrEqual(1);
    for (const g of second.groups) for (const e of g.emails) expect(e.inviteId).toBe(g.inviteId);
    expect(convs.some((c) => c.groups.some((g) => g.title === "bad"))).toBe(false);
  });
});
