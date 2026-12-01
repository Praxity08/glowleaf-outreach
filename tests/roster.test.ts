import { readFileSync, existsSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { parseRoster } from "../src/lib/roster";
import { CREATORS, INVITES, workbook } from "./helpers";

const errors = (buf: Buffer) => parseRoster(buf).issues.filter((i) => i.level === "error").map((i) => i.message);

describe("roster validation", () => {
  it("accepts a well-formed roster", () => {
    const r = parseRoster(workbook({ Creators: CREATORS, Invitations: INVITES }));
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.creators).toHaveLength(4);
    expect(r.invitations[0]).toMatchObject({ inviteId: "INV-001", creatorId: "C001", managerEmail: "manager@example.com" });
  });

  it("reads the provided template", () => {
    const p = path.join(__dirname, "fixtures", "Glowleaf_Input_Template.xlsx");
    if (!existsSync(p)) return;
    const r = parseRoster(readFileSync(p));
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.invitations).toHaveLength(1);
    expect(r.creators[0]).toMatchObject({ standardFee: 10000, maxFee: 14000 });
  });

  it("rejects a missing sheet", () => {
    expect(errors(workbook({ Creators: CREATORS }))).toEqual([expect.stringMatching(/Missing sheet: "Invitations"/)]);
    expect(errors(workbook({ Invitations: INVITES }))[0]).toMatch(/Missing sheet: "Creators"/);
  });

  it("rejects an invitation for an unknown creator", () => {
    const inv = [...INVITES, { ...INVITES[0], invite_id: "INV-009", creator_id: "C999" }];
    expect(errors(workbook({ Creators: CREATORS, Invitations: inv }))).toEqual([expect.stringMatching(/INV-009.*C999.*isn't on the Creators sheet/)]);
  });

  it("rejects a creator with no email", () => {
    const cr = CREATORS.map((c, i) => (i === 1 ? { ...c, email: "" } : c));
    expect(errors(workbook({ Creators: cr, Invitations: INVITES }))).toEqual([expect.stringMatching(/C002.*no email/)]);
  });

  it("rejects an invitation with no manager email", () => {
    const inv = INVITES.map((x, i) => (i === 2 ? { ...x, manager_email: null } : x));
    expect(errors(workbook({ Creators: CREATORS, Invitations: inv }))).toEqual([expect.stringMatching(/INV-003 has no manager email/)]);
  });

  it("rejects garbage files without throwing", () => {
    expect(errors(Buffer.from("this is not excel"))[0]).toMatch(/isn.t an Excel workbook/);
    expect(errors(Buffer.alloc(0)).length).toBeGreaterThan(0);
  });

  it("flags bad fees, duplicates and max below standard", () => {
    const cr = [...CREATORS, { ...CREATORS[0] }, { ...CREATORS[1], creator_id: "C010", standard_fee: "abc" }, { ...CREATORS[2], creator_id: "C011", max_fee: 100 }];
    const e = errors(workbook({ Creators: cr, Invitations: [...INVITES, INVITES[0]] }));
    expect(e.join("\n")).toMatch(/C001 appears more than once/);
    expect(e.join("\n")).toMatch(/INV-001 appears more than once/);
    expect(e.join("\n")).toMatch(/C010.*standard_fee/);
    expect(e.join("\n")).toMatch(/C011.*lower than/);
  });

  it("tolerates different header spellings, sheet names and fee formats", () => {
    const cr = CREATORS.map((c) => ({ "Creator ID": c.creator_id, Name: c.name, "Email Address": c.email, Niche: c.niche, "Standard Fee": `₹${Number(c.standard_fee).toLocaleString("en-IN")}`, "Max Fee": c.max_fee }));
    const inv = INVITES.map((i) => ({ "Invite ID": i.invite_id, "Creator ID": i.creator_id, Campaign: i.campaign, Product: "Glow Serum", Deliverables: i.deliverables, "Posting Deadline": i.post_deadline, "Manager Email": i.manager_email }));
    const r = parseRoster(workbook({ "creator list": cr, invitations: inv }));
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.creators[0].standardFee).toBe(10000);
    expect(r.invitations[0].product).toBe("Glow Serum");
  });

  it("reads an optional Replies sheet", () => {
    const r = parseRoster(workbook({ Creators: CREATORS, Invitations: INVITES, Replies: [{ invite_id: "INV-001", reply: "Yes!" }, { invite_id: "INV-404", reply: "?" }] }));
    expect(r.scriptedReplies).toEqual([{ inviteId: "INV-001", text: "Yes!", row: 2 }]);
    expect(r.issues.some((i) => i.level === "warning" && /INV-404/.test(i.message))).toBe(true);
  });
});
