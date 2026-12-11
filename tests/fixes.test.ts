// Clearer rejections, fixing a rejected roster in the app, and asking before emailing anyone
// who opted out.
import { mkdtempSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { beforeAll, describe, expect, it } from "vitest";
import { fileErrorEmail } from "../src/lib/emails";
import { isFixable, whereOf } from "../src/lib/issues";
import { formIssues, rosterFromForm } from "../src/lib/manual";
import { applyFixes, parseRoster } from "../src/lib/roster";
import { CREATORS, INVITES, workbook } from "./helpers";

const errorsOf = (buf: Buffer) => parseRoster(buf).issues.filter((i) => i.level === "error");

describe("rejection messages", () => {
  const bad = workbook({
    Creators: [{ ...CREATORS[0], email: "" }, ...CREATORS.slice(1)],
    Invitations: [...INVITES.slice(0, 3), { ...INVITES[3], creator_id: "C099", manager_email: "" }],
  });

  it("say where each problem is, what it is and how to fix it", () => {
    const errs = errorsOf(bad);
    expect(errs).toHaveLength(3);
    for (const e of errs) {
      expect(e.fix).toBeTruthy();
      expect(isFixable(e)).toBe(true);
    }
    expect(errs.map(whereOf)).toEqual(["Creators sheet, row 2", "Invitations sheet, row 5", "Invitations sheet, row 5"]);
    const unknown = errs.find((e) => e.field === "creator_id")!;
    expect(unknown.value).toBe("C099");
    expect(unknown.options).toEqual(["C001", "C002", "C003", "C004"]);
  });

  it("explain in the manager email why nothing at all was sent", () => {
    const mail = fileErrorEmail(["manager@example.com"], "bad.xlsx", parseRoster(bad).issues);
    expect(mail.subject).toBe("Creator outreach: roster file rejected");
    expect(mail.body).toMatch(/Why nothing was sent: .*whole roster passes/);
    expect(mail.body).toMatch(/1\. Creators sheet, row 2\n {3}Problem: .*no email address\.\n {3}How to fix: /);
  });

  it("can't be typed away when a whole sheet is missing", () => {
    const errs = errorsOf(workbook({ Creators: CREATORS }));
    expect(errs[0].message).toMatch(/Missing sheet: "Invitations"/);
    expect(errs[0].fix).toMatch(/Add a sheet named Invitations/);
    expect(isFixable(errs[0])).toBe(false);
  });

  it("read naturally for the typed-in form, one line per shared field", () => {
    const form = rosterFromForm({
      campaign: "Glow",
      managerEmail: "",
      creators: [
        { name: "A", email: "a@example.com", standardFee: "100", maxFee: "200" },
        { name: "B", email: "nope", standardFee: "100", maxFee: "200" },
      ],
    });
    const issues = formIssues(parseRoster(form).issues).filter((i) => i.level === "error");
    expect(issues.map((i) => [i.where, i.message])).toEqual([
      ["Creator 2", 'Creator C002 – B has an invalid email address: "nope".'],
      ["Campaign details", "No manager email was entered."],
    ]);
  });
});

describe("fixing a rejected roster in the app", () => {
  it("writes typed answers into the file, which then passes the same checks", () => {
    const bad = workbook({
      Creators: [{ ...CREATORS[0], email: "", max_fee: "lots" }, ...CREATORS.slice(1)],
      Invitations: [...INVITES.slice(0, 3), { ...INVITES[3], creator_id: "C099", manager_email: "" }],
    });
    expect(errorsOf(bad)).toHaveLength(4);
    const fixed = applyFixes(bad, [
      { sheet: "Creators", row: 2, field: "email", value: "riya@example.com" },
      { sheet: "Creators", row: 2, field: "max_fee", value: "₹14,000" },
      { sheet: "Invitations", row: 5, field: "creator_id", value: "C004" },
      { sheet: "Invitations", row: 5, field: "manager_email", value: "manager@example.com" },
    ]);
    expect(errorsOf(fixed)).toEqual([]);
    const r = parseRoster(fixed);
    expect(r.creators[0].maxFee).toBe(14000);
    expect(r.invitations[3].creatorId).toBe("C004");
  });

  it("ignores fixes for sheets or columns that don't exist", () => {
    const ok = workbook({ Creators: CREATORS, Invitations: INVITES });
    const out = applyFixes(ok, [
      { sheet: "Nope", row: 2, field: "email", value: "x@example.com" },
      { sheet: "Creators", row: 2, field: "niche", value: "hacked" },
      { sheet: "Creators", row: 1, field: "email", value: "header@example.com" },
    ]);
    expect(parseRoster(out).creators).toEqual(parseRoster(ok).creators);
  });
});

describe("creators who asked not to be emailed", () => {
  beforeAll(() => {
    process.env.GLOWLEAF_DATA_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), "glowleaf-dnc-")), "db.json");
    delete process.env.GEMINI_API_KEY;
    delete process.env.GMAIL_USER;
    delete process.env.DATABASE_URL;
  });

  const roster = (emails: string[], replies: { invite_id: string; reply: string }[] = []) =>
    workbook({
      Creators: emails.map((email, i) => ({ ...CREATORS[i], email })),
      Invitations: INVITES.slice(0, emails.length),
      ...(replies.length ? { Replies: replies } : {}),
    });

  it("blocks only the exact address, so other +tags still get emails", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const first = await createFromUpload(
      "first.xlsx",
      roster(["squad+c09@example.com", "squad+c10@example.com"], [{ invite_id: "INV-001", reply: "Please remove me from your list" }]),
      "standard",
    );
    expect(first.ok && first.campaign.invitations[0].status).toBe("DECLINED");

    const again = await createFromUpload("again.xlsx", roster(["squad+c09@example.com", "squad+c11@example.com"]), "standard");
    if (!again.ok) throw new Error("should start");
    const [c09, c11] = again.campaign.invitations;
    expect(c09.status).toBe("DECLINED");
    expect(c09.outcome).toMatch(/previously asked not to be emailed \(\d{4}-\d{2}-\d{2}, in "Glow Serum Launch"\)/);
    expect(again.campaign.emails.filter((e) => e.inviteId === "INV-001")).toEqual([]);
    expect(c11.status).toBe("AWAITING_REPLY");
  });

  it("asks first when the app requests it, and starts nothing", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const { getStore } = await import("../src/lib/store");
    const before = (await getStore().listCampaigns(100)).length;
    const res = await createFromUpload("ask.xlsx", roster(["squad+c09@example.com", "new@example.com"]), "standard", { mode: "ask" });
    expect("needsDecision" in res && res.needsDecision).toBe(true);
    if (!("needsDecision" in res)) return;
    expect(res.optedOut).toEqual([
      expect.objectContaining({ inviteId: "INV-001", name: "Riya Kapoor", email: "squad+c09@example.com", campaign: "Glow Serum Launch", reply: "Please remove me from your list" }),
    ]);
    expect((await getStore().listCampaigns(100)).length).toBe(before);
  });

  it("emails an opted-out creator only when the manager says so", async () => {
    const { createFromUpload } = await import("../src/lib/runner");
    const res = await createFromUpload("anyway.xlsx", roster(["SQUAD+c09@example.com", "new2@example.com"]), "standard", {
      mode: "ask",
      contactAnyway: ["squad+c09@example.com"],
    });
    // contactAnyway alone doesn't skip the question; the app sends it without mode "ask".
    expect("needsDecision" in res).toBe(true);
    const go = await createFromUpload("anyway.xlsx", roster(["SQUAD+c09@example.com", "new2@example.com"]), "standard", {
      contactAnyway: ["squad+c09@example.com"],
    });
    if (!go.ok) throw new Error("should start");
    const inv = go.campaign.invitations[0];
    expect(inv.status).toBe("AWAITING_REPLY");
    expect(go.campaign.emails.filter((e) => e.inviteId === "INV-001").map((e) => e.kind)).toEqual(["offer"]);
    expect(go.campaign.log.some((l) => /manager chose to email them anyway/.test(l.text))).toBe(true);
  });
});

describe("old do-not-contact list", () => {
  it("is rebuilt once from campaign history with exact addresses", async () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "glowleaf-mig-")), "db.json");
    const inv = (email: string, optedOut: boolean, outcome: string) => ({ inviteId: "INV-001", creatorEmail: email, optedOut, outcome });
    writeFileSync(
      file,
      JSON.stringify({
        campaigns: {
          a: { id: "a", title: "Old", createdAt: 1_700_000_000_000, status: "COMPLETE", emails: [], invitations: [inv("squad+c09@example.com", true, "Creator asked not to be emailed again. No further emails will be sent.")] },
          b: { id: "b", title: "Later", createdAt: 1_700_000_100_000, status: "COMPLETE", emails: [], invitations: [inv("squad+c10@example.com", true, "Creator previously asked not to be emailed. Not contacted.")] },
        },
        processed: {},
        optOuts: ["squad@example.com"],
        meta: {},
        locks: {},
      }),
    );
    process.env.GLOWLEAF_DATA_FILE = file;
    const { vi } = await import("vitest");
    vi.resetModules();
    const { migrateOptOuts } = await import("../src/lib/runner");
    const { getStore } = await import("../src/lib/store");
    await migrateOptOuts();
    const list = await getStore().getOptOuts();
    expect([...list.keys()]).toEqual(["squad+c09@example.com"]);
    expect(list.get("squad+c09@example.com")).toMatchObject({ campaign: "Old", inviteId: "INV-001" });
  });
});
