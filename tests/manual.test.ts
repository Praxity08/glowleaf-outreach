import { describe, expect, it } from "vitest";
import { ManualInputError, rosterFromForm } from "../src/lib/manual";
import { parseRoster } from "../src/lib/roster";

const base = {
  campaign: "Glow Serum Launch",
  product: "",
  deliverables: "1 Reel and 2 Stories",
  deadline: "2027-01-15",
  managerEmail: "manager@example.com",
};
const creator = (over: Record<string, unknown> = {}) => ({ name: "Riya Kapoor", email: "riya@example.com", niche: "Skincare", standardFee: "10000", maxFee: "14000", ...over });

describe("manual entry", () => {
  it("turns the form into a roster that passes the same checks as an upload", () => {
    const r = parseRoster(rosterFromForm({ ...base, creators: [creator(), creator({ name: "Arjun", email: "arjun@example.com", standardFee: "₹8,000", maxFee: 11000 })] }));
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.creators.map((c) => [c.id, c.email, c.standardFee, c.maxFee])).toEqual([
      ["C001", "riya@example.com", 10000, 14000],
      ["C002", "arjun@example.com", 8000, 11000],
    ]);
    expect(r.invitations.map((i) => [i.inviteId, i.creatorId, i.campaign, i.deliverables, i.managerEmail])).toEqual([
      ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "manager@example.com"],
      ["INV-002", "C002", "Glow Serum Launch", "1 Reel and 2 Stories", "manager@example.com"],
    ]);
  });

  it("skips fully blank creator rows", () => {
    const r = parseRoster(rosterFromForm({ ...base, creators: [creator(), { name: "", email: "", niche: "", standardFee: "", maxFee: "" }] }));
    expect(r.creators).toHaveLength(1);
  });

  it("reports typing mistakes as errors, naming the creator", () => {
    const r = parseRoster(rosterFromForm({ ...base, creators: [creator({ email: "not-an-email" }), creator({ email: "b@example.com", standardFee: "15000", maxFee: "12000" })] }));
    const errors = r.issues.filter((i) => i.level === "error").map((i) => i.message).join("\n");
    expect(errors).toMatch(/C001/);
    expect(errors).toMatch(/C002/);
  });

  it("refuses an empty or oversized form before building anything", () => {
    expect(() => rosterFromForm({ ...base, creators: [] })).toThrow(ManualInputError);
    expect(() => rosterFromForm(null as unknown as object)).toThrow(ManualInputError);
    expect(() => rosterFromForm({ ...base, creators: Array.from({ length: 201 }, (_, i) => creator({ email: `c${i}@example.com` })) })).toThrow(/200/);
  });
});
