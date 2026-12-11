"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MailCard } from "@/components/MailCard";
import type { SystemStatus } from "@/components/Nav";
import { useToast } from "@/components/Toast";
import { whereOf, WHY_HELD } from "@/lib/issues";
import type { Campaign, Invitation, LogEntry } from "@/lib/types";
import { delay, duration, firstName, money, shortDate, sinceStart, STAT_ORDER, STATUS_LABEL } from "@/lib/ui";

type View = { campaign: Campaign; clock: number; nextTimerAt: number | null; system: SystemStatus };
type Tab = "invitations" | "emails" | "log";

const QUICK_REPLIES = [
  "Yes, happy to do it!",
  "I'd do it for 12,000.",
  "My rate is 25k for this. Another brand offered me 30k.",
  "Okay, that works. Deal.",
  "Sure, but I'd want exclusivity for 3 months and paid ad usage.",
  "Hmm, maybe. Let me think about it.",
  "Not interested, thanks.",
  "Please stop emailing me.",
];

function dotColor(l: LogEntry) {
  const t = l.text;
  if (!l.inviteId) return /summary/i.test(t) ? "#0B7A4B" : "#C8F169";
  if (t.startsWith("Reply read") || t.startsWith("Reply received")) return "#CDB8FF";
  if (t.startsWith("ESCALATED")) return "#FFD25A";
  if (t.startsWith("CONFIRMED")) return "#C8F169";
  if (t.startsWith("DECLINED") || t.startsWith("NO_RESPONSE")) return "#FF8F6B";
  return "#FFF8EE";
}

function feeOnTable(inv: Invitation) {
  if (inv.status === "CONFIRMED" && inv.agreedFee !== null) return `${money(inv.agreedFee)} (agreed)`;
  return `${money(inv.currentOffer)} offered · standard ${money(inv.standardFee)} · max ${money(inv.maxFee)}`;
}

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("invitations");
  const [selected, setSelected] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [lastRead, setLastRead] = useState<{ inviteId: string; text: string; bad?: boolean } | null>(null);
  const [toast, flash] = useToast();
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? "Couldn't load this campaign.");
      else {
        setView(json);
        setError(null);
      }
    } catch {
      setError("Couldn't reach the server. Retrying…");
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => {
      const want = new URLSearchParams(window.location.search).get("inv");
      if (want) setSelected(want);
      load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const active = view?.campaign.status === "ACTIVE";
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [active, load]);

  const c = view?.campaign;
  const inv = useMemo(() => {
    if (!c || !c.invitations.length) return null;
    return c.invitations.find((i) => i.inviteId === selected) ?? c.invitations.find((i) => i.status === "AWAITING_REPLY") ?? c.invitations[0];
  }, [c, selected]);

  function select(inviteId: string) {
    if (inv?.inviteId === inviteId) return;
    if (swapTimer.current) clearTimeout(swapTimer.current);
    setSwapping(true);
    swapTimer.current = setTimeout(() => {
      setSelected(inviteId);
      setReply("");
      setSwapping(false);
    }, 150);
  }

  async function post(url: string, body: unknown, label: string) {
    setBusy(label);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        flash(json.error ?? `That didn't work (HTTP ${res.status}). Please try again.`);
        return null;
      }
      if (json.campaign) setView(json);
      else await load();
      return json;
    } catch {
      flash("Couldn't reach the server. Please try again.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function sendReply() {
    if (!inv || !reply.trim()) return;
    const json = await post(`/api/campaigns/${id}/reply`, { inviteId: inv.inviteId, text: reply }, "reply");
    if (!json) return;
    setReply("");
    const cl = json.classification;
    const text = cl
      ? `${cl.intent}${cl.fee !== null ? ` (${cl.fee})` : ""}${cl.extraRequests?.length ? ` + ${cl.extraRequests.join(", ").toLowerCase()}` : ""}`
      : "logged only (invitation already closed)";
    setLastRead({ inviteId: inv.inviteId, text });
    flash(`Read as: ${text}`);
  }

  async function checkInbox() {
    const json = await post("/api/tick", null, "inbox");
    if (!json) return;
    if (json.skipped) flash("Checked a moment ago. Try again in a few seconds.");
    else if (json.inbox) flash(json.inbox.error ? `Inbox error: ${json.inbox.error}` : `Inbox checked · ${json.inbox.matched ?? 0} new repl${json.inbox.matched === 1 ? "y" : "ies"}`);
    else flash("Timers checked · sandbox mode has no inbox to read");
  }

  async function skipWait() {
    const json = await post(`/api/campaigns/${id}/fast-forward`, null, "skip");
    if (json) flash(json.campaign?.status === "COMPLETE" ? "Skipped ahead · every invitation is resolved" : "Skipped ahead · the next automatic step ran");
  }

  if (error && !view)
    return (
      <main className="page">
        <Link href="/" className="backlink">
          ← All campaigns
        </Link>
        <div className="alert bad" role="alert">
          <div className="alert-title">
            <span className="alert-bang">!</span>
            {error}
          </div>
        </div>
      </main>
    );
  if (!view || !c)
    return (
      <main className="page">
        <Link href="/" className="backlink">
          ← All campaigns
        </Link>
        <div className="empty">Loading campaign…</div>
      </main>
    );

  const counts = Object.fromEntries(STAT_ORDER.map((s) => [s, c.invitations.filter((i) => i.status === s).length]));
  const open = counts.AWAITING_REPLY;
  const nextIn = view.nextTimerAt !== null ? view.nextTimerAt - view.clock : null;
  const at = (ms: number) => sinceStart(c.createdAt, ms);
  const thread = (i: Invitation) => c.emails.filter((e) => e.inviteId === i.inviteId);
  const errors = c.issues.filter((i) => i.level === "error");
  const warnings = c.issues.filter((i) => i.level === "warning");
  const summaryMail = c.emails.find((e) => e.kind === "summary");
  const modes = [c.speed === "fast" ? "fast timers" : "standard timers", ...(c.scripted ? ["simulation"] : []), c.emailMode === "gmail" && !c.scripted ? "live email" : "sandbox"];

  return (
    <main className="page" style={{ gap: 20 }}>
      <div className="camp-bar">
        <Link href="/" className="backlink">
          ← All campaigns
        </Link>
      </div>
      <header className="page-head" style={{ paddingTop: 0 }}>
        <div>
          <h1 className="camp-title">{c.title}</h1>
          <div className="camp-meta">
            <span className="mono">{c.fileName}</span>
            <span>Started {shortDate(c.createdAt, true)}</span>
            {modes.map((m) => (
              <span key={m} className="mode-tag">
                {m}
              </span>
            ))}
          </div>
        </div>
        <span className={`pill lg ${c.status}`}>{STATUS_LABEL[c.status]}</span>
      </header>

      {c.status === "REJECTED" ? (
        <div className="cols c380">
          <section className="rejected" role="alert" data-testid="file-rejected">
            <div className="rejected-head">
              <span className="alert-bang">!</span>
              <h2>The file was rejected. Nothing was sent to creators.</h2>
            </div>
            <p className="alert-why">{WHY_HELD}</p>
            <ul>
              {errors.map((e, i) => (
                <li key={i}>
                  <span className="issue-where">{whereOf(e)}</span>
                  {e.message}
                  {e.fix && <span className="issue-fix">How to fix: {e.fix}</span>}
                </li>
              ))}
            </ul>
            <div className="alert-note">
              {c.managerEmails.length ? `We emailed the manager (${c.managerEmails.join(", ")}) with this list.` : "No valid manager email was in the file, so these problems are only shown here."}
            </div>
            <Link href="/" className="btn">
              Upload the file again to fix these in the app
            </Link>
          </section>
          <section className="stack">
            <h3 className="h3-label">{c.emails.length ? "Email sent to the manager" : "No email was sent"}</h3>
            {c.emails.map((e, i) => (
              <MailCard key={e.id} e={e} time={at(e.at)} style={delay(i)} />
            ))}
            {warnings.length > 0 && (
              <div className="alert warn">
                <div className="alert-title">Also worth checking</div>
                <ul>
                  {warnings.map((w, i) => (
                    <li key={i}>{w.message}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {warnings.length > 0 && (
            <div className="alert warn">
              <div className="alert-title">
                {warnings.length} warning{warnings.length > 1 ? "s" : ""} (didn&apos;t stop the run)
              </div>
              <ul>
                {warnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="stats">
            {STAT_ORDER.map((s, i) => (
              <div key={s} className={`stat ${s}`} style={delay(i)}>
                <b>{counts[s]}</b>
                <span>{STATUS_LABEL[s]}</span>
              </div>
            ))}
          </div>

          {c.status === "ACTIVE" && (
            <div className="activebar">
              <span className="dot" />
              <span className="txt">
                <strong>Still being chased: {open}</strong>
                {nextIn !== null ? ` · next automatic step in ${duration(nextIn)}` : ""} · elapsed {at(view.clock)} of the 2-hour window
              </span>
              <div className="btns">
                <button className="btn ghost-dark small" disabled={!!busy} onClick={checkInbox}>
                  {busy === "inbox" ? "Checking…" : "Check inbox now"}
                </button>
                <button className="btn lime small" disabled={!!busy} onClick={skipWait} title="Skip the wait and run the next timer now">
                  {busy === "skip" ? "Skipping…" : "Skip wait ⏩"}
                </button>
              </div>
            </div>
          )}

          <section className={`summary-card ${c.summaryText ? "done" : ""}`} aria-labelledby="sum-h">
            <div className="card-head" style={{ alignItems: "center" }}>
              <h2 id="sum-h">Creator outreach summary</h2>
              <span className="summary-note">
                {c.summaryText ? `Emailed to ${c.managerEmails.join(", ")}${summaryMail ? ` · ${at(summaryMail.at)}` : ""}` : `Waiting on ${open}`}
              </span>
            </div>
            {c.summaryText ? (
              <pre className="summary" data-testid="summary">
                {c.summaryText}
              </pre>
            ) : (
              <p style={{ fontSize: 16 }}>The summary is emailed once every invitation is resolved. {open} still open.</p>
            )}
          </section>

          <section className="glass" style={{ padding: "clamp(14px,2.4vw,24px)", gap: 18 }}>
            <div role="tablist" aria-label="Campaign views" className="seg">
              {(
                [
                  ["invitations", `Invitations (${c.invitations.length})`],
                  ["emails", `All emails (${c.emails.length})`],
                  ["log", "Activity log"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                  {label}
                </button>
              ))}
            </div>

            {tab === "invitations" && inv && (
              <div className="split rise">
                <div className="inv-list">
                  {c.invitations.map((i, n) => (
                    <button key={i.inviteId} className="inv-row" aria-pressed={inv.inviteId === i.inviteId} onClick={() => select(i.inviteId)} style={delay(n)}>
                      <span className="inv-id">{i.inviteId}</span>
                      <span className="inv-who">
                        <b>{i.creatorName}</b>
                        <span>{i.creatorEmail}</span>
                      </span>
                      <span className="inv-fees">
                        <span className="mono">
                          {i.standardFee} / {i.maxFee}
                        </span>
                        {i.status === "CONFIRMED" && i.agreedFee !== null && <b>Agreed {i.agreedFee}</b>}
                      </span>
                      <span className={`pill ${i.status}`}>{STATUS_LABEL[i.status]}</span>
                    </button>
                  ))}
                  <p className="list-note">Fees are standard / approved maximum.</p>
                </div>

                <aside className={`detail ${swapping ? "swap" : ""}`} aria-label="Invitation detail">
                  <div className="detail-head">
                    <div>
                      <div className="mono muted" style={{ fontSize: 13 }}>
                        {inv.inviteId}
                      </div>
                      <div className="detail-name">{inv.creatorName}</div>
                    </div>
                    <span className={`pill md ${inv.status}`}>{STATUS_LABEL[inv.status]}</span>
                  </div>
                  <div className={`where ${inv.status}`}>{inv.outcome}</div>
                  <Link href={`/conversations?creator=${encodeURIComponent(inv.creatorEmail)}`} className="linkbtn">
                    See every email with {firstName(inv.creatorName)} →
                  </Link>
                  <dl className="facts">
                    <dt>Campaign</dt>
                    <dd>
                      {inv.campaign || "–"}
                      {inv.product ? ` (${inv.product})` : ""}
                    </dd>
                    <dt>Deliverables</dt>
                    <dd>{inv.deliverables || "–"}</dd>
                    <dt>Deadline</dt>
                    <dd>{inv.deadline || "–"}</dd>
                    <dt>Manager</dt>
                    <dd>{inv.managerEmail}</dd>
                    <dt>Fee on the table</dt>
                    <dd>{feeOnTable(inv)}</dd>
                  </dl>

                  {inv.status === "AWAITING_REPLY" && !c.scripted && (
                    <div className="simbox">
                      <div className="simbox-title">
                        Simulate a reply <span>· as {firstName(inv.creatorName)}</span>
                      </div>
                      <div className="quick">
                        {QUICK_REPLIES.map((q) => (
                          <button key={q} type="button" onClick={() => setReply(q)}>
                            {q}
                          </button>
                        ))}
                      </div>
                      <label className="field sub">
                        Reply text
                        <textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type what the creator says…" />
                      </label>
                      <button className="btn small" disabled={!!busy || !reply.trim()} onClick={sendReply}>
                        {busy === "reply" ? "Reading reply…" : "Send as creator reply"}
                      </button>
                    </div>
                  )}
                  {lastRead?.inviteId === inv.inviteId && <div className="readas">Read as: {lastRead.text}</div>}

                  <div className="thread">
                    <h3 className="h3-label">Conversation</h3>
                    {thread(inv).length === 0 ? (
                      <div className="empty sm">No emails yet.</div>
                    ) : (
                      thread(inv).map((e, n) => <MailCard key={e.id} e={e} time={at(e.at)} creatorName={inv.creatorName} style={delay(n)} />)
                    )}
                  </div>
                </aside>
              </div>
            )}
            {tab === "invitations" && !inv && <div className="empty sm">This campaign has no invitations.</div>}

            {tab === "emails" && (
              <div className="thread wide-thread rise">
                {c.emails.length === 0 ? (
                  <div className="empty sm">No emails yet.</div>
                ) : (
                  [...c.emails].reverse().map((e, n) => {
                    const who = c.invitations.find((i) => i.inviteId === e.inviteId)?.creatorName;
                    return <MailCard key={e.id} e={e} time={at(e.at)} creatorName={who} style={delay(n)} />;
                  })
                )}
              </div>
            )}

            {tab === "log" && (
              <ol className="timeline rise">
                {c.log.map((l, n) => (
                  <li key={n} style={delay(n)}>
                    <span className="t">{at(l.at)}</span>
                    <span className="rail">
                      <i style={{ background: dotColor(l) }} />
                      <b />
                    </span>
                    <span className="x">
                      <span className="mono">{l.inviteId ?? "—"}</span>
                      {l.text}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      {toast}
    </main>
  );
}
