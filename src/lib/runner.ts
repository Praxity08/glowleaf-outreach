// Orchestration: upload -> offers -> replies/timers -> summary. All state changes happen under one lock.
import { emailMode, senderAddress } from "./config";
import { classifyReply, stripQuoted } from "./classify";
import * as E from "./emails";
import { applyReply, applyTimers, buildInvitations, campaignNow, isOpen, log, maybeSummary, nextTimerAt, startCampaign, timingFor, voiceOf, type Outgoing } from "./engine";
import { readInbox, sendEmail } from "./mailer";
import { EMAIL_RE, parseRoster } from "./roster";
import { getStore, LockBusyError, withLock } from "./store";
import type { Campaign, Classification, EmailRecord, Invitation } from "./types";
import { DEFAULT_VOICE, sanitizeVoice, type VoiceGuide } from "./voice";
import { writeInVoice } from "./writer";

const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const emailId = () => Math.random().toString(36).slice(2, 10);

/** Lower-cases and drops "+tag" so replies from a base address still match. */
export const normEmail = (e: string) => {
  const [local, domain] = e.trim().toLowerCase().split("@");
  return domain ? `${local.split("+")[0]}@${domain}` : e.trim().toLowerCase();
};

async function save(c: Campaign) {
  const ok = await getStore().saveCampaign(c);
  if (!ok) throw new Error("Campaign was changed by another process; please retry.");
}

/** Runs fn over items with at most `limit` in flight, keeping order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** The voice guide currently saved in the app (falls back to the default). */
export async function loadVoice(): Promise<VoiceGuide> {
  const raw = await getStore().getMeta("voiceGuide");
  if (!raw) return DEFAULT_VOICE; // "" means "use the built-in default", so default updates reach everyone
  try {
    return sanitizeVoice(JSON.parse(raw));
  } catch {
    return DEFAULT_VOICE;
  }
}

/** Saves a custom guide, or (input === null) goes back to the built-in default. */
export async function saveVoice(input: unknown): Promise<VoiceGuide> {
  if (input === null) {
    await getStore().setMeta("voiceGuide", "");
    return DEFAULT_VOICE;
  }
  const v = sanitizeVoice(input);
  await getStore().setMeta("voiceGuide", JSON.stringify(v));
  return v;
}

/**
 * Writes (voice guide + optional AI), sends and records drafted emails.
 * Never emails an opted-out creator.
 */
async function deliver(c: Campaign, outgoing: Outgoing[]) {
  const sandbox = c.scripted || c.emailMode === "sandbox";
  const v = voiceOf(c);
  const lastReply = (inviteId: string | null) =>
    [...c.emails].reverse().find((e) => e.direction === "in" && e.inviteId === inviteId)?.body;
  const written = await mapLimit(outgoing, 5, (o) => {
    const inv = o.inviteId ? c.invitations.find((i) => i.inviteId === o.inviteId) : undefined;
    return writeInVoice(o.kind, inv, o.draft, v, { allowAi: !c.scripted, creatorReply: lastReply(o.inviteId) });
  });
  for (const [idx, o] of outgoing.entries()) {
    const { draft, voice } = written[idx];
    const inv = o.inviteId ? c.invitations.find((i) => i.inviteId === o.inviteId) : undefined;
    const toCreator = Boolean(inv && draft.to.some((t) => normEmail(t) === normEmail(inv.creatorEmail)));
    if (toCreator && inv?.optedOut) {
      log(c, inv.inviteId, `Blocked a ${o.kind} email: creator asked not to be contacted.`);
      continue;
    }
    const thread = toCreator && inv ? inv.threadMessageIds : [];
    const res = await sendEmail({
      to: draft.to,
      subject: draft.subject,
      body: draft.body,
      fromName: toCreator ? v.senderName : undefined,
      inReplyTo: thread[thread.length - 1],
      references: thread,
      sandbox,
    });
    const rec: EmailRecord = {
      id: emailId(),
      direction: "out",
      kind: o.kind,
      inviteId: o.inviteId,
      from: senderAddress(),
      to: draft.to,
      subject: draft.subject,
      body: draft.body,
      at: campaignNow(c),
      realAt: Date.now(),
      delivery: res.delivery,
      messageId: res.messageId,
      error: res.error,
      voice: draft.parts ? voice : undefined,
    };
    c.emails.push(rec);
    if (voice.note) log(c, o.inviteId, voice.note);
    if (voice.issues.length) log(c, o.inviteId, `Voice check on "${o.kind}" email: ${voice.issues.join("; ")}`);
    if (toCreator && inv) inv.threadMessageIds.push(res.messageId);
    if (res.delivery === "failed") log(c, o.inviteId, `Email "${draft.subject}" to ${draft.to.join(", ")} failed to send: ${res.error}`);
  }
}

// ---------------- Upload ----------------

export type UploadResult =
  | { ok: true; campaign: Campaign }
  | { ok: false; campaign: Campaign; issues: Campaign["issues"]; managerNotified: string[] };

export async function createFromUpload(fileName: string, data: Buffer, speed: "standard" | "fast"): Promise<UploadResult> {
  const parsed = parseRoster(data);
  const errors = parsed.issues.filter((i) => i.level === "error");
  const now = Date.now();
  const managers = [...new Set(parsed.invitations.map((i) => i.managerEmail.trim()).filter((e) => EMAIL_RE.test(e)))];
  const titles = [...new Set(parsed.invitations.map((i) => i.campaign).filter(Boolean))];
  const scripted = parsed.scriptedReplies.length > 0;
  const mode = emailMode();

  const c: Campaign = {
    id: newId(),
    createdAt: now,
    fileName,
    title: titles.join(", ") || fileName,
    status: "ACTIVE",
    speed,
    scripted,
    emailMode: mode,
    clockOffsetMs: 0,
    timing: timingFor(speed, mode === "gmail" && !scripted),
    managerEmails: managers,
    invitations: [],
    emails: [],
    issues: parsed.issues,
    log: [],
    summarySentAt: null,
    summaryText: null,
    completedAt: null,
    voice: await loadVoice(),
    version: 0,
  };

  return withLock(async () => {
    if (errors.length) {
      c.status = "REJECTED";
      log(c, null, `File rejected with ${errors.length} problem(s). Nothing was sent to creators.`);
      if (managers.length) await deliver(c, [{ kind: "file_error", inviteId: null, draft: E.fileErrorEmail(managers, fileName, parsed.issues) }]);
      else log(c, null, "No valid manager email in the file, so the problems are shown here only.");
      await save(c);
      return { ok: false, campaign: c, issues: parsed.issues, managerNotified: managers };
    }

    c.invitations = buildInvitations(parsed.creators, parsed.invitations, now);
    log(c, null, `Roster accepted: ${c.invitations.length} invitation(s) for ${parsed.creators.length} creator(s).${c.scripted ? " Replies sheet found: running as a simulation (no real emails)." : ""}`);

    // Respect the do-not-contact list from earlier campaigns.
    const optOuts = await getStore().getOptOuts();
    for (const inv of c.invitations) {
      if (optOuts.has(normEmail(inv.creatorEmail))) {
        inv.optedOut = true;
        inv.status = "DECLINED";
        inv.closedAt = now;
        inv.outcome = "Creator previously asked not to be emailed. Not contacted.";
        log(c, inv.inviteId, `DECLINED: ${inv.outcome}`);
      }
    }

    await deliver(c, startCampaign(c).filter((o) => c.invitations.find((i) => i.inviteId === o.inviteId && isOpen(i))));
    await save(c);

    if (c.scripted) {
      for (const r of parsed.scriptedReplies) {
        const inv = c.invitations.find((i) => i.inviteId === r.inviteId)!;
        await handleReply(c, inv, r.text, { source: "scripted", from: inv.creatorEmail });
        c.clockOffsetMs += 60_000; // a minute between scripted replies keeps the timeline readable
      }
      await runToCompletion(c);
      await save(c);
    } else {
      await deliver(c, maybeSummary(c)); // e.g. everyone was on the do-not-contact list
      await save(c);
    }
    return { ok: true, campaign: c };
  });
}

// ---------------- Replies ----------------

type ReplyMeta = { source: "email" | "simulated" | "scripted"; from: string; messageId?: string; subject?: string };

async function handleReply(c: Campaign, inv: Invitation, rawText: string, meta: ReplyMeta): Promise<Classification | null> {
  const text = stripQuoted(rawText).slice(0, 5000);
  const record: EmailRecord = {
    id: emailId(),
    direction: "in",
    kind: "creator_reply",
    inviteId: inv.inviteId,
    from: meta.from,
    to: [senderAddress()],
    subject: meta.subject ?? `Re: ${E.creatorSubject(inv)}`,
    body: text,
    at: campaignNow(c),
    realAt: Date.now(),
    delivery: meta.source === "email" ? "received" : "simulated",
    messageId: meta.messageId,
  };
  c.emails.push(record);
  if (meta.messageId) inv.threadMessageIds.push(meta.messageId);

  if (!isOpen(inv)) {
    record.read = `logged only (already ${inv.status})`;
    log(c, inv.inviteId, `Reply received but invitation is already ${inv.status}; no action taken.`);
    return null;
  }
  const cls = await classifyReply(text, {
    creatorName: inv.creatorName,
    deliverables: inv.deliverables,
    campaign: inv.campaign,
    product: inv.product,
    deadline: inv.deadline,
    currentOffer: inv.currentOffer,
    stage: inv.stage,
  });
  log(
    c,
    inv.inviteId,
    `Reply read (${cls.source === "ai" ? "AI" : "rules"}): ${cls.intent}${cls.fee !== null ? ` ${cls.fee}` : ""}${cls.extraRequests.length ? `; extra requests: ${cls.extraRequests.join(", ")}` : ""}. ${cls.summary}${cls.note ? ` (${cls.note})` : ""}`,
  );
  record.read = `${cls.intent}${cls.fee !== null ? ` (${cls.fee})` : ""}${cls.extraRequests.length ? ` + ${cls.extraRequests.join(", ").toLowerCase()}` : ""}`;
  const out = applyReply(c, inv, text, cls);
  await deliver(c, out);
  if (cls.intent === "unsubscribe") await getStore().addOptOut(normEmail(inv.creatorEmail));
  await deliver(c, maybeSummary(c));
  return cls;
}

/** A reply typed into the app on behalf of a creator (for testing and demos). */
export async function simulateReply(campaignId: string, inviteId: string, text: string) {
  return withLock(async () => {
    const c = await getStore().getCampaign(campaignId);
    if (!c) throw new UserError("Campaign not found.", 404);
    const inv = c.invitations.find((i) => i.inviteId.toLowerCase() === inviteId.toLowerCase());
    if (!inv) throw new UserError(`Invitation ${inviteId} isn't part of this campaign.`, 404);
    if (!text.trim()) throw new UserError("Type the creator's reply first.");
    if (c.status === "REJECTED") throw new UserError("This file was rejected, so there is nothing to reply to.");
    const cls = await handleReply(c, inv, text, { source: "simulated", from: inv.creatorEmail });
    await save(c);
    return { campaign: c, classification: cls };
  });
}

// ---------------- Timers ----------------

function runTimers(c: Campaign) {
  return applyTimers(c);
}

/** Jumps the campaign clock to the next timer (reminder, no-response or cut-off) and runs it. */
export async function fastForward(campaignId: string) {
  return withLock(async () => {
    const c = await getStore().getCampaign(campaignId);
    if (!c) throw new UserError("Campaign not found.", 404);
    if (c.status !== "ACTIVE") return c;
    const next = nextTimer(c);
    if (next !== null) {
      const now = campaignNow(c);
      if (next > now) {
        c.clockOffsetMs += next - now + 1;
        const gap = next - now;
        log(c, null, `Fast-forwarded the clock by ${gap < 90_000 ? `${Math.max(1, Math.round(gap / 1000))}s` : `${Math.round(gap / 60000)} min`} to the next timer.`);
      }
    }
    await deliver(c, runTimers(c));
    await deliver(c, maybeSummary(c));
    await save(c);
    return c;
  });
}

export function nextTimer(c: Campaign): number | null {
  const times = c.invitations.map((i) => nextTimerAt(c, i)).filter((t): t is number => t !== null);
  return times.length ? Math.min(...times) : null;
}

/** For scripted runs: advance simulated time until every invitation is resolved. */
async function runToCompletion(c: Campaign) {
  for (let guard = 0; guard < 100 && c.status === "ACTIVE"; guard++) {
    const next = nextTimer(c);
    if (next !== null) {
      const now = campaignNow(c);
      if (next > now) c.clockOffsetMs += next - now + 1;
    }
    await deliver(c, runTimers(c));
    await deliver(c, maybeSummary(c));
    if (next === null && c.status === "ACTIVE") break;
  }
}

// ---------------- Inbox polling + tick ----------------

function matchInbound(campaigns: Campaign[], m: { from: string; subject: string; inReplyTo: string[] }) {
  // 1. Thread headers point at one of our creator emails.
  for (const c of campaigns)
    for (const inv of c.invitations)
      if (m.inReplyTo.some((id) => inv.threadMessageIds.includes(id))) return { c, inv };

  // Manager replies to escalations / summaries are not creator replies.
  if (/ESCALATION|outreach summary|roster file rejected/i.test(m.subject)) return null;
  const from = normEmail(m.from);

  // 2. Subject carries an invite ID.
  const bySubject: { c: Campaign; inv: Invitation }[] = [];
  for (const c of campaigns)
    for (const inv of c.invitations) {
      const re = new RegExp(`(^|[^A-Za-z0-9])${inv.inviteId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`, "i");
      if (re.test(m.subject)) bySubject.push({ c, inv });
    }
  if (bySubject.length) {
    const sameSender = bySubject.filter((x) => normEmail(x.inv.creatorEmail) === from);
    const pool = sameSender.length ? sameSender : bySubject.filter((x) => !x.c.managerEmails.map(normEmail).includes(from) || normEmail(x.inv.creatorEmail) === from);
    pool.sort((a, b) => Number(isOpen(b.inv)) - Number(isOpen(a.inv)) || b.c.createdAt - a.c.createdAt);
    if (pool[0]) return pool[0];
  }

  // 3. Sender is a creator with exactly one open invitation.
  const open = campaigns.flatMap((c) => c.invitations.filter((i) => isOpen(i) && normEmail(i.creatorEmail) === from).map((inv) => ({ c, inv })));
  if (open.length === 1) return open[0];
  return null;
}

export type TickReport = { ran: boolean; inbox?: { read: number; matched: number; error?: string }; campaigns: number; skipped?: string };

/** One heartbeat: read replies, run timers, send summaries. Safe to call often. */
export async function tick(opts: { force?: boolean } = {}): Promise<TickReport> {
  const store = getStore();
  if (!opts.force) {
    const last = Number((await store.getMeta("lastTick")) ?? 0);
    if (Date.now() - last < 10_000) return { ran: false, campaigns: 0, skipped: "ran recently" };
  }
  try {
    return await withLock(async () => {
      await store.setMeta("lastTick", String(Date.now()));
      const campaigns = (await store.activeCampaigns()).filter((c) => !c.scripted);
      const dirty = new Set<Campaign>();
      let matched = 0;
      let inbox: TickReport["inbox"];
      const live = campaigns.filter((c) => c.emailMode === "gmail");
      if (live.length && emailMode() === "gmail") {
        const since = new Date(Math.min(...live.map((c) => c.createdAt)) - 24 * 3600_000);
        const started = Date.now();
        const me = senderAddress().toLowerCase();
        const res = await readInbox(since, async (m) => {
          if (Date.now() - started > 35_000) return false; // leave the rest for the next tick
          if (await store.isProcessed(m.messageId)) return true;
          if (m.from === me || m.automated) {
            await store.markProcessed(m.messageId);
            return true;
          }
          const hit = matchInbound(live, m);
          if (hit && m.date >= hit.c.createdAt - 60_000) {
            await handleReply(hit.c, hit.inv, m.text, { source: "email", from: m.from, messageId: m.messageId, subject: m.subject });
            dirty.add(hit.c);
            matched++;
          }
          await store.markProcessed(m.messageId);
          return true;
        });
        inbox = { read: res.read, matched, error: res.error };
      }
      for (const c of campaigns) {
        // One broken campaign must never stall the timers of the others.
        try {
          const before = JSON.stringify(c.invitations.map((i) => [i.status, i.reminderSent]));
          await deliver(c, runTimers(c));
          await deliver(c, maybeSummary(c));
          if (before !== JSON.stringify(c.invitations.map((i) => [i.status, i.reminderSent]))) dirty.add(c);
        } catch (e) {
          console.error(`timers failed for campaign ${c.id}`, e);
        }
      }
      for (const c of dirty) await save(c);
      return { ran: true, inbox, campaigns: campaigns.length };
    }, 2_000);
  } catch (e) {
    if (e instanceof LockBusyError) return { ran: false, campaigns: 0, skipped: "busy" };
    throw e;
  }
}

export class UserError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
