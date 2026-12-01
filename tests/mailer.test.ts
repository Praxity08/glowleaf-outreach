import { describe, expect, it } from "vitest";
import * as E from "../src/lib/emails";
import { buildInvitations } from "../src/lib/engine";
import { bodyToHtml } from "../src/lib/mailer";

const [inv] = buildInvitations(
  [{ id: "C001", name: "Riya Kapoor", email: "riya@example.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 }],
  [{ inviteId: "INV-001", creatorId: "C001", campaign: "Glow Serum Launch", product: "", deliverables: "1 Reel", deadline: "2027-01-15", managerEmail: "m@example.com" }],
  Date.now(),
);
const textOf = (html: string) => html.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "\n").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');

describe("HTML part of outgoing email", () => {
  it("carries every word of the plain-text offer, with the details as a list", () => {
    const offer = E.offerEmail(inv);
    const html = bodyToHtml(offer.body);
    expect(html).toContain("<li>Fee: ₹10,000</li>");
    for (const word of offer.body.split(/\s+/).filter((w) => w && w !== "•")) expect(textOf(html)).toContain(word);
    expect(html).not.toMatch(/<(img|a|script)\b/i);
  });

  it("keeps summary lines exactly as written, one per line", () => {
    const body = "Hi,\n\nINV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\n\nTeam Glowleaf";
    const lines = textOf(bodyToHtml(body)).split("\n").map((l) => l.trim()).filter(Boolean);
    expect(lines).toContain("INV-001 | CONFIRMED | 12000");
    expect(lines).toContain("INV-002 | DECLINED | -");
  });

  it("escapes anything that looks like markup", () => {
    expect(bodyToHtml("a <b>bold</b> & \"quote\"")).toContain("a &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quote&quot;");
  });
});
