"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MailCard } from "@/components/MailCard";
import type { Conversation } from "@/lib/conversations";
import { ago, AVATAR_BG, delay, firstName, initials, money, shortDate, sinceStart, STATUS_LABEL } from "@/lib/ui";

type Filter = "all" | "needs" | "waiting" | "confirmed" | "closed";
type Dir = "all" | "sent" | "received";

const FILTERS: [Filter, string, (c: Conversation) => boolean][] = [
  ["all", "All", () => true],
  ["needs", "Needs you", (c) => c.status === "ESCALATED"],
  ["waiting", "Waiting", (c) => c.status === "AWAITING_REPLY"],
  ["confirmed", "Confirmed", (c) => c.status === "CONFIRMED"],
  ["closed", "Closed", (c) => c.status === "DECLINED" || c.status === "NO_RESPONSE"],
];

const norm = (e: string) => e.trim().toLowerCase().replace(/\+[^@]*@/, "@");

export function Conversations({ initial }: { initial: string | null }) {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dir, setDir] = useState<Dir>("all");
  const [selected, setSelected] = useState<string | null>(initial ? norm(initial) : null);
  const [swapping, setSwapping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setList(json.conversations);
        setError(false);
      } else setError(true);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const i = setInterval(load, 8000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [load]);

  const avatar = useMemo(() => {
    const m = new Map<string, string>();
    list?.forEach((c, i) => m.set(c.key, AVATAR_BG[i % AVATAR_BG.length]));
    return m;
  }, [list]);

  const q = query.trim().toLowerCase();
  const fn = FILTERS.find((f) => f[0] === filter)![2];
  const shown = (list ?? []).filter(fn).filter((c) => !q || [c.name, c.email, ...c.groups.map((g) => g.inviteId)].join(" ").toLowerCase().includes(q));
  const person = list?.find((c) => c.key === selected) ?? shown[0] ?? list?.[0] ?? null;

  function select(key: string) {
    if (person?.key === key) return;
    if (timer.current) clearTimeout(timer.current);
    setSwapping(true);
    timer.current = setTimeout(() => {
      setSelected(key);
      setSwapping(false);
    }, 150);
  }

  const totals = (list ?? []).reduce((a, c) => ({ sent: a.sent + c.sent, received: a.received + c.received }), { sent: 0, received: 0 });
  const latest = person?.groups[0];
  const visible = (g: Conversation["groups"][number]) => g.emails.filter((e) => dir === "all" || (dir === "sent" ? e.direction === "out" : e.direction === "in"));
  const nothing = person ? person.groups.every((g) => visible(g).length === 0) : true;
  let n = 0;

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1 className="h-page">Conversations</h1>
          <p className="lede">Every email we&apos;ve sent each creator and every reply we got back, across all campaigns.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span className="counter">
            <strong>{totals.sent}</strong> sent
          </span>
          <span className="counter dark">
            <strong>{totals.received}</strong> received
          </span>
        </div>
      </header>

      {list === null && !error ? (
        <div className="empty">Loading conversations…</div>
      ) : error && !list ? (
        <div className="alert bad" role="alert">
          <div className="alert-title">Couldn&apos;t load conversations.</div>
          <button className="linkbtn" style={{ color: "inherit" }} onClick={load}>
            Try again
          </button>
        </div>
      ) : !list || list.length === 0 || !person ? (
        <div className="empty">
          <div className="spark" aria-hidden="true">
            ✦
          </div>
          <div className="t">No conversations yet.</div>
          <div>
            Start a campaign on the <Link href="/">Campaigns</Link> page and every creator thread will show up here.
          </div>
        </div>
      ) : (
        <div className="split">
          <section className="glass people" aria-label="Creators">
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or INV-…" aria-label="Search creators" />
            <div className="filters">
              {FILTERS.map(([k, label, f]) => (
                <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                  {label} <span>{list.filter(f).length}</span>
                </button>
              ))}
            </div>
            <div className="person-list">
              {shown.map((c, i) => (
                <button key={c.key} className="person" aria-pressed={c.key === person.key} onClick={() => select(c.key)} style={delay(i)}>
                  <span className="avatar" style={{ background: avatar.get(c.key) }}>
                    {initials(c.name)}
                  </span>
                  <span className="person-main">
                    <span className="person-top">
                      <b>{c.name}</b>
                      <span>{c.lastAt ? ago(c.lastAt) : ""}</span>
                    </span>
                    <span className="snippet">{c.last ? `${c.last.direction === "out" ? "You: " : ""}${c.last.body.replace(/\s+/g, " ")}` : "No emails yet"}</span>
                    <span className="person-foot">
                      <span className={`pill xs ${c.status}`}>{STATUS_LABEL[c.status]}</span>
                      <span>
                        ↑{c.sent} · ↓{c.received}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
              {shown.length === 0 && (
                <div className="empty sm">
                  <span className="spark" aria-hidden="true">
                    ✦
                  </span>
                  <span className="t">No creators match that.</span>
                  <button
                    className="linkbtn"
                    style={{ alignSelf: "center" }}
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className={`glass convo ${swapping ? "swap" : ""}`} aria-label="Conversation">
            <div className="convo-head">
              <span className="avatar lg" style={{ background: avatar.get(person.key) }}>
                {initials(person.name)}
              </span>
              <div className="who">
                <div className="convo-name">{person.name}</div>
                <div className="convo-email">{person.email}</div>
              </div>
              {latest && (
                <Link href={`/campaigns/${latest.campaignId}?inv=${encodeURIComponent(latest.inviteId)}`} className="btn ghost small">
                  Open in campaign →
                </Link>
              )}
            </div>
            <div className="mini-stats">
              <div>
                <b>{person.sent}</b>
                <span>Sent to {firstName(person.name)}</span>
              </div>
              <div className="dark">
                <b>{person.received}</b>
                <span>Received</span>
              </div>
              <div>
                <b>{person.groups.length}</b>
                <span>Campaign{person.groups.length === 1 ? "" : "s"}</span>
              </div>
            </div>
            <div role="tablist" aria-label="Filter emails" className="seg light">
              {(
                [
                  ["all", "All"],
                  ["sent", "Sent"],
                  ["received", "Received"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={dir === k} onClick={() => setDir(k)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="thread wide-thread" style={{ maxWidth: "none" }}>
              {person.groups.map((g) => (
                <div key={`${g.campaignId}-${g.inviteId}`} className="thread">
                  <div className="divider" style={delay(n++)}>
                    <Link href={`/campaigns/${g.campaignId}?inv=${encodeURIComponent(g.inviteId)}`}>{g.title}</Link>
                    <span className={`pill xs ${g.status}`}>{STATUS_LABEL[g.status]}</span>
                    <span className="meta">
                      <span className="mono">{g.inviteId}</span> · {g.status === "CONFIRMED" && g.agreedFee !== null ? `Agreed ${money(g.agreedFee)} · ` : ""}Started {shortDate(g.createdAt, true)}
                    </span>
                    <span className="rule" />
                  </div>
                  {visible(g).map((e) => (
                    <MailCard key={e.id} e={e} time={sinceStart(g.createdAt, e.at)} creatorName={person.name} style={delay(n++)} sentPrefix />
                  ))}
                </div>
              ))}
              {nothing && (
                <div className="empty sm">
                  {dir === "received" ? `Nothing here yet. ${firstName(person.name)} hasn't replied.` : dir === "sent" ? "Nothing sent yet." : "No emails yet."}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
