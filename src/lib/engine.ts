// The negotiation rules. Pure functions: they change campaign state and return the
// emails to send; runner.ts does the sending and saving.
import * as E from "./emails";
import { formatFeePlain } from "./money";
import { FAST_LIVE_TIMING, FAST_TIMING, STANDARD_TIMING } from "./config";
import { DEFAULT_VOICE, sanitizeVoice } from "./voice";
import type { Campaign, Classification, Creator, EmailKind, FinalStatus, Invitation, InvitationInput } from "./types";

export type Outgoing = { kind: EmailKind; inviteId: string | null; draft: E.Draft };

export const campaignNow = (c: Campaign, wall = Date.now()) => wall + c.clockOffsetMs;

/** The campaign's saved voice, filled out with defaults so guides saved by older versions still work. */
export const voiceOf = (c: Campaign) => (c.voice ? sanitizeVoice(c.voice) : DEFAULT_VOICE);

export const isOpen = (inv: Invitation) => inv.status === "AWAITING_REPLY";

export function log(c: Campaign, inviteId: string | null, text: string, wall = Date.now()) {
  c.log.push({ at: campaignNow(c, wall), realAt: wall, inviteId, text });
}

function close(c: Campaign, inv: Invitation, status: FinalStatus, outcome: string, now: number) {
  inv.status = status;
  inv.outcome = outcome;
  inv.closedAt = now;
  log(c, inv.inviteId, `${status}: ${outcome}`);
}

export function buildInvitations(creators: Creator[], inputs: InvitationInput[], now: number): Invitation[] {
  return inputs.map((i) => {
    const cr = creators.find((c) => c.id === i.creatorId)!;
    return {
      ...i,
      creatorName: cr.name,
      creatorEmail: cr.email,
      niche: cr.niche,
      standardFee: cr.standardFee,
      maxFee: cr.maxFee,
      status: "AWAITING_REPLY",
      stage: "OFFER",
      currentOffer: cr.standardFee,
      agreedFee: null,
      counterSent: false,
      clarificationAsked: false,
      reminderSent: false,
      reminderAt: null,
      optedOut: false,
      awaitingSince: now,
      closedAt: null,
      outcome: `Offered standard fee ${formatFeePlain(cr.standardFee)}; waiting for a reply.`,
      escalationReason: null,
      threadMessageIds: [],
    };
  });
}

/** Real email (not a simulation) gets human-sized fast timers; see FAST_LIVE_TIMING. */
export function timingFor(speed: "standard" | "fast", realEmail = false) {
  if (speed !== "fast") return STANDARD_TIMING;
  return realEmail ? FAST_LIVE_TIMING : FAST_TIMING;
}

/** Initial offers: everyone gets the standard fee on file. */
export function startCampaign(c: Campaign): Outgoing[] {
  return c.invitations.map((inv) => ({ kind: "offer" as const, inviteId: inv.inviteId, draft: E.offerEmail(inv, voiceOf(c)) }));
}

/**
 * Applies one creator reply to an invitation.
 * Order of precedence: do-not-contact > extra terms (escalate) > decline > fee > yes > unclear.
 */
export function applyReply(c: Campaign, inv: Invitation, replyText: string, cls: Classification, wall = Date.now()): Outgoing[] {
  const now = campaignNow(c, wall);
  const out: Outgoing[] = [];
  const send = (kind: EmailKind, draft: E.Draft) => out.push({ kind, inviteId: inv.inviteId, draft });

  if (!isOpen(inv)) {
    log(c, inv.inviteId, `Reply received after the invitation was closed (${inv.status}); no action taken.`, wall);
    return out;
  }

  const awaitNext = () => {
    inv.awaitingSince = now;
  };

  // 1. Do not contact again.
  if (cls.intent === "unsubscribe") {
    inv.optedOut = true;
    close(c, inv, "DECLINED", "Creator asked not to be emailed again. No further emails will be sent.", now);
    // Same person on other invitations in this campaign: stop those too.
    for (const other of c.invitations) {
      if (other !== inv && isOpen(other) && other.creatorEmail.toLowerCase() === inv.creatorEmail.toLowerCase()) {
        other.optedOut = true;
        close(c, other, "DECLINED", `Creator asked not to be emailed again (on ${inv.inviteId}).`, now);
      }
    }
    return out;
  }

  // 2. Terms the brief doesn't cover: neither agree nor refuse, hand to the manager.
  if (cls.extraRequests.length) {
    inv.escalationReason = cls.extraRequests.join("; ");
    close(c, inv, "ESCALATED", `Asked for terms outside the brief (${inv.escalationReason}). Sent to the manager to decide.`, now);
    send("escalation_hold", E.escalationHoldEmail(inv, cls.extraRequests, voiceOf(c)));
    out.push({
      kind: "escalation",
      inviteId: inv.inviteId,
      draft: E.escalationEmail(inv, cls.extraRequests, replyText, cls.fee),
    });
    return out;
  }

  // 3. A clear no.
  if (cls.intent === "decline") {
    close(c, inv, "DECLINED", "Creator declined the offer.", now);
    send("close", E.closeEmail(inv, "declined", voiceOf(c)));
    return out;
  }

  // 4. A fee was named.
  if (cls.intent === "propose_fee" && cls.fee !== null) {
    const fee = cls.fee;
    if (fee <= inv.maxFee) {
      inv.agreedFee = fee;
      close(
        c,
        inv,
        "CONFIRMED",
        fee <= inv.currentOffer
          ? `Creator agreed at ${formatFeePlain(fee)}.`
          : `Creator asked for ${formatFeePlain(fee)}, within the approved maximum of ${formatFeePlain(inv.maxFee)}; agreed.`,
        now,
      );
      send("confirm", E.confirmEmail(inv, fee, voiceOf(c)));
      return out;
    }
    if (!inv.counterSent) {
      inv.counterSent = true;
      inv.stage = "COUNTER";
      inv.currentOffer = inv.maxFee;
      inv.outcome = `Creator asked for ${formatFeePlain(fee)}, above the maximum. Countered once at ${formatFeePlain(inv.maxFee)} (final).`;
      log(c, inv.inviteId, inv.outcome, wall);
      awaitNext();
      send("counter", E.counterEmail(inv, fee, voiceOf(c)));
      return out;
    }
    close(c, inv, "DECLINED", `Creator still wanted ${formatFeePlain(fee)} after the final offer of ${formatFeePlain(inv.maxFee)}. Politely declined.`, now);
    send("decline", E.finalNoEmail(inv, voiceOf(c)));
    return out;
  }

  // 5. A clear yes to the fee on the table.
  if (cls.intent === "accept") {
    inv.agreedFee = inv.currentOffer;
    close(c, inv, "CONFIRMED", `Creator said yes to ${formatFeePlain(inv.currentOffer)}.`, now);
    send("confirm", E.confirmEmail(inv, inv.currentOffer, voiceOf(c)));
    return out;
  }

  // 6. Unclear: ask once, then treat as a no.
  if (!inv.clarificationAsked) {
    inv.clarificationAsked = true;
    inv.stage = inv.stage === "COUNTER" ? "COUNTER" : "CLARIFY";
    inv.outcome = `Reply was unclear ("${cls.summary}"). Asked once for clarification.`;
    log(c, inv.inviteId, inv.outcome, wall);
    awaitNext();
    send("clarify", E.clarifyEmail(inv, voiceOf(c)));
    return out;
  }
  close(c, inv, "DECLINED", "Reply was still unclear after one clarification, so it was treated as a no.", now);
  send("close", E.closeEmail(inv, "unclear", voiceOf(c)));
  return out;
}

/** When the next timer fires for an open invitation (campaign clock). */
export function nextTimerAt(c: Campaign, inv: Invitation): number | null {
  if (!isOpen(inv)) return null;
  const hardStop = c.createdAt + c.timing.hardStopMs;
  const t = inv.reminderSent
    ? Math.max(inv.reminderAt ?? 0, inv.awaitingSince) + c.timing.noResponseAfterMs
    : inv.awaitingSince + c.timing.reminderAfterMs;
  return Math.min(t, hardStop);
}

/** Reminders, NO_RESPONSE marking and the two-hour hard stop. */
export function applyTimers(c: Campaign, wall = Date.now()): Outgoing[] {
  const now = campaignNow(c, wall);
  const out: Outgoing[] = [];
  const hardStop = c.createdAt + c.timing.hardStopMs;
  for (const inv of c.invitations) {
    if (!isOpen(inv)) continue;
    if (now >= hardStop) {
      close(c, inv, "NO_RESPONSE", "No reply before the two-hour cut-off.", now);
      continue;
    }
    if (!inv.reminderSent && now >= inv.awaitingSince + c.timing.reminderAfterMs) {
      inv.reminderSent = true;
      inv.reminderAt = now;
      inv.outcome = "No reply yet; sent the one reminder.";
      log(c, inv.inviteId, inv.outcome, wall);
      out.push({ kind: "reminder", inviteId: inv.inviteId, draft: E.reminderEmail(inv, voiceOf(c)) });
      continue;
    }
    if (inv.reminderSent && now >= Math.max(inv.reminderAt ?? 0, inv.awaitingSince) + c.timing.noResponseAfterMs) {
      close(c, inv, "NO_RESPONSE", "No reply after the reminder. Will not be contacted again.", now);
    }
  }
  return out;
}

/** Summary goes out exactly once, when every invitation has a final status. */
export function maybeSummary(c: Campaign, wall = Date.now()): Outgoing[] {
  if (c.status !== "ACTIVE" || c.summarySentAt !== null) return [];
  if (c.invitations.some(isOpen)) return [];
  const draft = E.summaryEmail(c.managerEmails, c.invitations);
  c.summaryText = draft.body;
  c.summarySentAt = campaignNow(c, wall);
  c.completedAt = wall;
  c.status = "COMPLETE";
  log(c, null, "All invitations resolved. Summary sent to the manager.", wall);
  return [{ kind: "summary", inviteId: null, draft }];
}
