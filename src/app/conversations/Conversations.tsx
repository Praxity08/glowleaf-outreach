"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MailCard } from "@/components/MailCard";
import type { Conversation } from "@/lib/conversations";
import { ago, AVATAR_BG, delay, firstName, initials, money, shortDate, sinceStart, STATUS_LABEL } from "@/lib/ui";

type Filter = "all" | "needs" | "waiting" | "confirmed" | "closed";
type Dir = "all" | "sent" | "received";
type Source = "real" | "test" | "everything";

const FILTERS: [Filter, string, (c: Conversation) => boolean][] = [
  ["all", "All", () => true],
  ["needs", "Needs you", (c) => c.status === "ESCALATED"],
  ["waiting", "Waiting", (c) => c.status === "AWAITING_REPLY"],
  ["confirmed", "Confirmed", (c) => c.status === "CONFIRMED"],
  ["closed", "Closed", (c) => c.status === "DECLINED" || c.status === "NO_RESPONSE"],
];

const SOURCES: [Source, string][] = [
  ["real", "Real outreach"],
  ["test", "Test runs"],
  ["everything", "Everything"],
];

/** How many creators the list shows before "Show more". */
const PAGE = 30;

const norm = (e: string) => e.trim().toLowerCase().replace(/\+[^@]*@/, "@");

export function Conversations({ initial }: { initial: string | null }) {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [source, setSource] = useState<Source | null>(null);
  const [campaign, setCampaign] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [dir, setDir] = useState<Dir>("all");
  const [selected, setSelected] = useState<string | null>(initial ? norm(initial) : null);
  const [swapping, setSwapping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const convoRef = useRef<HTMLElement | null>(null);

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
    const i = setInterval(load, 10000);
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

  // Start on real outreach. With none yet (or a link to a test creator), start on test runs.
  const linked = list?.find((c) => c.key === selected);
  const src: Source = source ?? (!list ? "real" : linked ? (linked.test ? "test" : "real") : list.some((c) => !c.test) ? "real" : "test");
  const inSource = useMemo(() => (list ?? []).filter((c) => src === "everything" || (src === "test" ? c.test : !c.test)), [list, src]);

  // Campaigns in the current source, newest first, for the campaign picker.
  const campaigns = useMemo(() => {
    const m = new Map<string, { id: string; title: string; at: number; n: number }>();
    for (const c of inSource)
      for (const g of c.groups) {
        const e = m.get(g.campaignId) ?? { id: g.campaignId, title: g.title, at: g.createdAt, n: 0 };
        e.n++;
        m.set(g.campaignId, e);
      }
    return [...m.values()].sort((a, b) => b.at - a.at);
  }, [inSource]);
  const pick = campaign !== "all" && campaigns.some((c) => c.id === campaign) ? campaign : "all";
  const inCampaign = pick === "all" ? inSource : inSource.filter((c) => c.groups.some((g) => g.campaignId === pick));

  const q = query.trim().toLowerCase();
  const fn = FILTERS.find((f) => f[0] === filter)![2];
  const shown = inCampaign.filter(fn).filter((c) => !q || [c.name, c.email, ...c.groups.flatMap((g) => [g.inviteId, g.title])].join(" ").toLowerCase().includes(q));
  const page = shown.slice(0, limit);
  const person = (selected && shown.find((c) => c.key === selected)) || shown[0] || null;

  function select(key: string) {
    if (person?.key === key) return;
    if (timer.current) clearTimeout(timer.current);
    setSwapping(true);
    timer.current = setTimeout(() => {
      setSelected(key);
      setSwapping(false);
      threadRef.current?.scrollTo({ top: 0 });
      // On a phone the thread sits under the list, so bring it into view.
      if (window.matchMedia("(max-width: 860px)").matches) convoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  }

  const totals = inSource.reduce((a, c) => ({ sent: a.sent + c.sent, received: a.received + c.received }), { sent: 0, received: 0 });
  const testCount = (list ?? []).filter((c) => c.test).length;
  const visible = (g: Conversation["groups"][number]) => g.emails.filter((e) => dir === "all" || (dir === "sent" ? e.direction === "out" : e.direction === "in"));
  // With one campaign picked, show just that thread. Otherwise the newest is open and older ones fold away.
  const groups = person ? person.groups.filter((g) => pick === "all" || g.campaignId === pick) : [];
  const nothing = groups.every((g) => visible(g).length === 0);
  const latest = groups[0];

  return (
    <main className="page convos-page">
      <header className="page-head">
        <div>
          <h1 className="h-page">Conversations</h1>
          <p className="lede">Every email we&apos;ve sent each creator and every reply we got back.</p>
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
      ) : !list || list.length === 0 ? (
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
        <>
          <div className="convo-toolbar">
            <div role="tablist" aria-label="Which conversations" className="seg light">
              {SOURCES.map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={src === k}
                  onClick={() => {
                    setSource(k);
                    setCampaign("all");
                    setLimit(PAGE);
                  }}
                >
                  {label}
                  {k === "test" && testCount > 0 ? <span className="seg-n">{testCount}</span> : null}
                </button>
              ))}
            </div>
            <select
              className="campaign-pick"
              aria-label="Campaign"
              value={pick}
              onChange={(e) => {
                setCampaign(e.target.value);
                setLimit(PAGE);
              }}
            >
              <option value="all">All campaigns ({campaigns.length})</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {c.n} creator{c.n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </div>

          <div className="split convo-split">
            <section className="glass people" aria-label="Creators">
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                placeholder="Search name, email, campaign or INV-…"
                aria-label="Search creators"
              />
              <div className="filters">
                {FILTERS.map(([k, label, f]) => (
                  <button
                    key={k}
                    aria-pressed={filter === k}
                    onClick={() => {
                      setFilter(k);
                      setLimit(PAGE);
                    }}
                  >
                    {label} <span>{inCampaign.filter(f).length}</span>
                  </button>
                ))}
              </div>
              <div className="person-list">
                {page.map((c, i) => (
                  <button key={c.key} className="person" aria-pressed={c.key === person?.key} onClick={() => select(c.key)} style={delay(Math.min(i, 10))}>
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
                        {c.test && src === "everything" && <span className="tag-test">Test</span>}
                        <span>
                          ↑{c.sent} · ↓{c.received}
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
                {shown.length > page.length && (
                  <button className="btn ghost small more" onClick={() => setLimit((n) => n + PAGE)}>
                    Show {Math.min(PAGE, shown.length - page.length)} more
                  </button>
                )}
                {shown.length === 0 && (
                  <div className="empty sm">
                    <span className="spark" aria-hidden="true">
                      ✦
                    </span>
                    <span className="t">{inSource.length === 0 ? (src === "real" ? "No real outreach yet." : "No test runs yet.") : "No creators match that."}</span>
                    {inSource.length > 0 ? (
                      <button
                        className="linkbtn"
                        style={{ alignSelf: "center" }}
                        onClick={() => {
                          setQuery("");
                          setFilter("all");
                          setCampaign("all");
                          setLimit(PAGE);
                        }}
                      >
                        Clear filters
                      </button>
                    ) : (
                      <button className="linkbtn" style={{ alignSelf: "center" }} onClick={() => setSource("everything")}>
                        Show everything
                      </button>
                    )}
                  </div>
                )}
              </div>
              {shown.length > 0 && (
                <div className="list-foot">
                  Showing {page.length} of {shown.length}
                </div>
              )}
            </section>

            <section ref={convoRef} className={`glass convo ${swapping ? "swap" : ""}`} aria-label="Conversation" style={{ scrollMarginTop: 80 }}>
              {!person ? (
                <div className="empty sm">Pick a creator to see the emails.</div>
              ) : (
                <>
                  <div className="convo-head">
                    <span className="avatar lg" style={{ background: avatar.get(person.key) }}>
                      {initials(person.name)}
                    </span>
                    <div className="who">
                      <div className="convo-name">{person.name}</div>
                      <div className="convo-email">
                        {person.email}
                        {person.test && <span className="tag-test">Test run · no real emails</span>}
                      </div>
                    </div>
                    {latest && (
                      <Link href={`/campaigns/${latest.campaignId}?inv=${encodeURIComponent(latest.inviteId)}`} className="btn ghost small">
                        Open in campaign →
                      </Link>
                    )}
                  </div>
                  <div className="convo-bar">
                    <span className="convo-stats">
                      <b>{person.sent}</b> sent · <b>{person.received}</b> received · <b>{person.groups.length}</b> campaign{person.groups.length === 1 ? "" : "s"}
                    </span>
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
                  </div>
                  <div className="convo-scroll" ref={threadRef}>
                    {groups.map((g, gi) => (
                      <details key={`${person.key}-${g.campaignId}-${g.inviteId}`} className="thread-group" open={gi === 0}>
                        <summary className="divider">
                          <span className="tg-title">{g.title}</span>
                          <span className={`pill xs ${g.status}`}>{STATUS_LABEL[g.status]}</span>
                          <span className="meta">
                            <span className="mono">{g.inviteId}</span> · {g.status === "CONFIRMED" && g.agreedFee !== null ? `Agreed ${money(g.agreedFee)} · ` : ""}
                            {visible(g).length} email{visible(g).length === 1 ? "" : "s"} · {shortDate(g.createdAt, true)}
                          </span>
                        </summary>
                        <div className="thread">
                          {visible(g).map((e, i) => (
                            <MailCard key={e.id} e={e} time={sinceStart(g.createdAt, e.at)} creatorName={person.name} style={delay(Math.min(i, 8))} sentPrefix />
                          ))}
                        </div>
                      </details>
                    ))}
                    {nothing && (
                      <div className="empty sm">
                        {dir === "received" ? `Nothing here yet. ${firstName(person.name)} hasn't replied.` : dir === "sent" ? "Nothing sent yet." : "No emails yet."}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
