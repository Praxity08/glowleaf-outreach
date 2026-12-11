// Every email the agent sends. Creator emails follow the voice guide (voice.ts). Subjects start with the invite ID, except the two
// manager emails whose subjects the brief fixes: "ESCALATION [INV-004]" and "Creator outreach summary".
import { BRAND } from "./config";
import { formatFeeINR, formatFeePlain } from "./money";
import type { Invitation, Issue } from "./types";
import { applySwaps, assemble, DEFAULT_VOICE, greetingFor, type EmailParts, type VoiceGuide } from "./voice";
import { issuesAsText, WHY_HELD } from "./issues";

export type Draft = { to: string[]; subject: string; body: string; parts?: EmailParts };

export const creatorSubject = (inv: Invitation) =>
  `[${inv.inviteId}] ${BRAND} collaboration${inv.campaign ? ` – ${inv.campaign}` : ""}`;

const first = (name: string) => name.split(/\s+/)[0] || name;
const nicheWords = (inv: Invitation) => (inv.niche ? `${inv.niche.toLowerCase()} content` : "content");
const campaignName = (inv: Invitation) => (inv.campaign ? `${BRAND}'s ${inv.campaign}` : `${BRAND}'s next campaign`);

function details(inv: Invitation, fee: number) {
  return [
    `Campaign: ${inv.campaign || "–"}${inv.product ? ` (${inv.product})` : ""}`,
    `Deliverables: ${inv.deliverables || "as discussed"}`,
    `Posting deadline: ${inv.deadline || "to be confirmed"}`,
    `Fee: ${formatFeeINR(fee)}`,
  ]
    .map((l) => `  • ${l}`)
    .join("\n");
}

/** Builds a creator email from its parts, applying the voice guide's greeting, sign-off and word swaps. */
export function creatorEmail(inv: Invitation, v: VoiceGuide, opening: string, facts: string, closing: string): Draft {
  const parts: EmailParts = {
    greeting: greetingFor(v, first(inv.creatorName)),
    opening: applySwaps(opening, v),
    facts,
    closing: applySwaps(closing, v),
    signature: `${v.signOff},\n${v.senderName}`,
  };
  return { to: [inv.creatorEmail], subject: creatorSubject(inv), body: assemble(parts), parts };
}

/** Rebuilds a draft after its opening/closing were rewritten (facts, greeting and signature stay fixed). */
export function withProse(d: Draft, opening: string, closing: string, v: VoiceGuide): Draft {
  if (!d.parts) return d;
  const parts = { ...d.parts, opening: applySwaps(opening, v), closing: applySwaps(closing, v) };
  return { ...d, body: assemble(parts), parts };
}

export function offerEmail(inv: Invitation, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Your ${nicheWords(inv)} has been on repeat at Glowleaf HQ, and we'd love to have you on ${campaignName(inv)}. Here's the plan:`,
    details(inv, inv.standardFee),
    `Sound good? Just reply "yes" and you're in. 🌿`,
  );
}

export function reminderEmail(inv: Invitation, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Popping back into your inbox in case this got buried. We'd still love to have you on ${campaignName(inv)}:`,
    details(inv, inv.currentOffer),
    `A quick yes or no works perfectly.`,
  );
}

export function counterEmail(inv: Invitation, asked: number, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Thanks for coming back to us, and for being upfront about your rate. ${formatFeeINR(asked)} is more than we can do for this one, but we really want you on board, so we can go up to ${formatFeeINR(inv.maxFee)}. That's our best and final offer:`,
    details(inv, inv.maxFee),
    `If that works, reply "yes" and it's a done deal.`,
  );
}

export function clarifyEmail(inv: Invitation, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Thanks for the reply! We just want to make sure we read you right, so here's the offer again:`,
    details(inv, inv.currentOffer),
    `Is it a "yes" to go ahead at this fee, or a "no" for now? Either answer is totally fine.`,
  );
}

export function confirmEmail(inv: Invitation, fee: number, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Yay, you're in! Here's what we've locked:`,
    details(inv, fee),
    `Our brand manager will be in touch soon with the product and the brief. We can't wait to see what you create. 🌿`,
  );
}

export function finalNoEmail(inv: Invitation, v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Thanks for being so open with us. ${formatFeeINR(inv.maxFee)} is the most we can do for this campaign, so we'll have to sit this one out.`,
    "",
    `We'd genuinely love to team up on a future drop.`,
  );
}

export function closeEmail(inv: Invitation, reason: "declined" | "unclear", v: VoiceGuide = DEFAULT_VOICE): Draft {
  return reason === "declined"
    ? creatorEmail(inv, v, `Totally understand, and thanks for letting us know.`, "", `We'll keep you in mind for future drops.`)
    : creatorEmail(
        inv,
        v,
        `Thanks for getting back to us. Since we couldn't lock this in, we'll take it as a no for now.`,
        "",
        `No hard feelings at all, and we'd love to work together on a future drop.`,
      );
}

export function escalationHoldEmail(inv: Invitation, requests: string[], v: VoiceGuide = DEFAULT_VOICE): Draft {
  return creatorEmail(
    inv,
    v,
    `Thanks for your reply! It mentions ${requests.map((r) => r.toLowerCase()).join(" and ")}, which our brand manager looks at personally, so we've passed your message along.`,
    "",
    `They'll get back to you directly.`,
  );
}

export function escalationEmail(inv: Invitation, requests: string[], reply: string, feeAsked: number | null): Draft {
  return {
    to: [inv.managerEmail],
    subject: `ESCALATION [${inv.inviteId}]`,
    body:
      `Invitation ${inv.inviteId} needs your decision.\n\n` +
      `Creator: ${inv.creatorName} (${inv.creatorEmail})\n` +
      `Campaign: ${inv.campaign || "–"}${inv.product ? ` (${inv.product})` : ""}\n` +
      `Deliverables: ${inv.deliverables || "–"}\n` +
      `Posting deadline: ${inv.deadline || "–"}\n` +
      `Fees on file: standard ${formatFeePlain(inv.standardFee)}, approved maximum ${formatFeePlain(inv.maxFee)}\n` +
      `Fee on the table: ${formatFeePlain(inv.currentOffer)}${feeAsked !== null ? `; creator asked for ${formatFeePlain(feeAsked)}` : ""}\n\n` +
      `The creator asked for something the brief doesn't cover:\n` +
      requests.map((r) => `  • ${r}`).join("\n") +
      `\n\nThe system has not agreed to or refused this. It told the creator you will reply directly, and it will not contact them again about this invitation.\n\n` +
      `Creator's reply:\n` +
      reply
        .trim()
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n"),
  };
}

export function summaryLine(inv: Invitation): string {
  const fee = inv.status === "CONFIRMED" && inv.agreedFee !== null ? formatFeePlain(inv.agreedFee) : "-";
  return `${inv.inviteId} | ${inv.status} | ${fee}`;
}

export function summaryEmail(managers: string[], invitations: Invitation[]): Draft {
  return {
    to: managers,
    subject: "Creator outreach summary",
    body: invitations.map(summaryLine).join("\n"),
  };
}

export function fileErrorEmail(managers: string[], fileName: string, issues: Issue[]): Draft {
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  return {
    to: managers,
    subject: "Creator outreach: roster file rejected",
    body:
      `The roster "${fileName}" could not be processed, so no emails were sent to any creator.\n\n` +
      `Why nothing was sent: ${WHY_HELD}\n\n` +
      `What to fix (${errors.length} problem${errors.length === 1 ? "" : "s"}):\n\n` +
      issuesAsText(errors) +
      (warnings.length ? `\n\nAlso worth checking (these don't stop the campaign):\n\n${issuesAsText(warnings)}` : "") +
      `\n\nYou can fix these in the app right after uploading, or correct the file and upload it again.`,
  };
}
