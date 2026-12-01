"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  emptyManualForm,
  ManualEntry,
  type ManualForm,
  manualReady,
} from "@/components/ManualEntry";
import { useToast } from "@/components/Toast";
import { delay, shortDate, STATUS_LABEL } from "@/lib/ui";

type Issue = {
  level: "error" | "warning";
  sheet?: string;
  row?: number;
  message: string;
};
type ListItem = {
  id: string;
  title: string;
  fileName: string;
  status: "ACTIVE" | "COMPLETE" | "REJECTED";
  createdAt: number;
  speed: string;
  scripted: boolean;
  counts: Record<string, number>;
  invitationCount: number;
};
type Rejection = {
  issues: Issue[];
  managerNotified: string[];
  campaignId: string | null;
  manual: boolean;
};

const RULES: React.ReactNode[] = [
  "The file is checked first. If anything is wrong, the manager is told and no creator is emailed.",
  "Every creator gets a personal offer at their standard fee.",
  "Ask within the max fee? Agreed on the spot. Above it? One counter at the max, never more, then a polite no.",
  <>
    Anything off-brief (exclusivity, ad usage) goes to the manager as{" "}
    <code>ESCALATION [INV-xxx]</code>.
  </>,
  "Unclear reply? One clarifying question. No reply? One reminder, then it's closed as no response.",
  <>
    One <code>Creator outreach summary</code> email once every creator is
    accounted for (within 2 hours).
  </>,
];

function outcome(c: ListItem) {
  if (c.status === "REJECTED") return "Nothing sent · problems in the file";
  const parts = (
    [
      "CONFIRMED",
      "DECLINED",
      "NO_RESPONSE",
      "ESCALATED",
      "AWAITING_REPLY",
    ] as const
  )
    .filter((s) => c.counts[s])
    .map(
      (s) =>
        `${c.counts[s]} ${s === "AWAITING_REPLY" ? "waiting" : s === "NO_RESPONSE" ? "no response" : s.toLowerCase()}`,
    );
  return parts.join(" · ") || `${c.invitationCount} invitations`;
}

const RUN_PAGE = 8;

function RunGroup({
  title,
  note,
  empty,
  runs,
  defaultOpen = false,
}: {
  title: string;
  note: string;
  empty: string;
  runs: ListItem[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [shown, setShown] = useState(RUN_PAGE);
  const ref = useRef<HTMLDetailsElement>(null);
  const anim = useRef<Animation | null>(null);
  const live = runs.filter((c) => c.status === "ACTIVE").length;

  // <details> snaps open and shut on its own, so animate the height by hand:
  // open it, then grow from the header's height; or shrink, then close it.
  function toggle(e: React.MouseEvent) {
    const d = ref.current;
    const head = d?.querySelector("summary");
    if (!d || !head || typeof d.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const closing = d.open && d.dataset.closing === undefined;
    const from = d.getBoundingClientRect().height;
    anim.current?.cancel();
    const shut = head.offsetHeight + (d.offsetHeight - d.clientHeight);
    let to: number;
    if (closing) {
      d.dataset.closing = "";
      to = shut;
    } else {
      delete d.dataset.closing;
      flushSync(() => setOpen(true));
      to = d.getBoundingClientRect().height;
    }
    const body = d.querySelector<HTMLElement>(".rg-body, .rg-empty");
    const duration = Math.min(520, 240 + Math.abs(to - from) * 0.25);
    const a = d.animate(
      { height: [`${from}px`, `${to}px`] },
      { duration, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    body?.animate(
      { opacity: closing ? [1, 0] : [0, 1] },
      { duration: duration * 0.8, easing: "ease", fill: "backwards" },
    );
    d.style.overflow = "hidden";
    anim.current = a;
    a.onfinish = () => {
      d.style.overflow = "";
      anim.current = null;
      if (closing) {
        delete d.dataset.closing;
        setOpen(false);
      }
    };
  }

  return (
    <details
      ref={ref}
      className="run-group"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary onClick={toggle}>
        <span className="rg-title">{title}</span>
        <span className="rg-count">{runs.length}</span>
        {live > 0 && <span className="rg-live">{live} running</span>}
        <span className="rg-note">{note}</span>
      </summary>
      {runs.length === 0 ? (
        <p className="rg-empty">{empty}</p>
      ) : (
        <div className="rg-body">
          {runs.slice(0, shown).map((c, i) => (
            <Link
              key={c.id}
              href={`/campaigns/${c.id}`}
              className="run-row"
              style={delay(i)}
            >
              <div className="run-main">
                <div className="run-name">
                  {c.title}
                </div>
                <div className="run-meta">
                  {c.fileName} · {shortDate(c.createdAt)}
                </div>
              </div>
              <div className="run-outcome">{outcome(c)}</div>
              <span className={`pill md ${c.status}`}>
                {STATUS_LABEL[c.status]}
              </span>
            </Link>
          ))}
          {runs.length > shown && (
            <button
              type="button"
              className="btn ghost small rg-more"
              onClick={() => setShown((n) => n + RUN_PAGE * 2)}
            >
              {runs.length - shown <= RUN_PAGE * 2
                ? `Show the last ${runs.length - shown}`
                : `Show ${RUN_PAGE * 2} more of ${runs.length - shown}`}
            </button>
          )}
        </div>
      )}
    </details>
  );
}

export default function Home() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "manual">("file");
  const [manual, setManual] = useState<ManualForm>(emptyManualForm);
  const [file, setFile] = useState<File | null>(null);
  const [fast, setFast] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [list, setList] = useState<ListItem[] | null>(null);
  const [listError, setListError] = useState(false);
  const [toast, flash] = useToast();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/campaigns", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setList(json.campaigns);
        setListError(false);
      } else setListError(true);
    } catch {
      setListError(true);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  function pick(f: File | undefined | null) {
    setError(null);
    setRejection(null);
    if (f) setFile(f);
  }

  async function tryBroken() {
    try {
      const res = await fetch("/api/template?kind=broken");
      const blob = await res.blob();
      pick(
        new File([blob], "Glowleaf_Broken_Roster.xlsx", { type: blob.type }),
      );
      flash("Loaded a roster with 3 mistakes. Upload it to see the rejection.");
    } catch {
      setError("Couldn't load the broken example. Please try again.");
    }
  }

  async function submit() {
    if (busy || (mode === "file" ? !file : !manualReady(manual))) return;
    setBusy(true);
    setError(null);
    setRejection(null);
    try {
      let res: Response;
      if (mode === "file") {
        const fd = new FormData();
        fd.append("file", file!);
        fd.append("speed", fast ? "fast" : "standard");
        res = await fetch("/api/campaigns", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/campaigns/manual", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...manual,
            speed: fast ? "fast" : "standard",
          }),
        });
      }
      const json = await res.json().catch(() => ({}));
      if (res.status === 201 && json.campaignId) {
        router.push(`/campaigns/${json.campaignId}`);
        return;
      }
      if (res.status === 422 && json.issues) {
        setRejection({
          issues: json.issues,
          managerNotified: json.managerNotified ?? [],
          campaignId: json.campaignId ?? null,
          manual: mode === "manual",
        });
        if (json.campaignId) load();
      } else {
        setError(
          json.error ??
            `${mode === "file" ? "Upload" : "Starting the campaign"} failed (HTTP ${res.status}). Please try again.`,
        );
      }
    } catch {
      setError(
        "Couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function switchMode(m: "file" | "manual") {
    setMode(m);
    setError(null);
    setRejection(null);
  }

  const errors = rejection?.issues.filter((i) => i.level === "error") ?? [];
  const warnings = rejection?.issues.filter((i) => i.level === "warning") ?? [];

  return (
    <main className="page" style={{ gap: 28 }}>
      <header className="hero">
        <span className="sticker">Glow, unfiltered. ✦</span>
        <h1>
          Lock creator collabs in <span className="hl">hours</span>, not days.
        </h1>
        <p>
          Drop in your creator roster or type creators in. We email everyone,
          negotiate inside your limits, flag anything off-brief, and report back
          once when every creator is accounted for.
        </p>
      </header>

      <div className="cols rise" style={{ animationDelay: ".15s" }}>
        <section
          className="glass lift"
          aria-labelledby="up-h"
          style={{ gap: 18 }}
        >
          <div className="card-head">
            <h2 id="up-h" className="h2">
              Start a campaign
            </h2>
            {mode === "file" && (
              <button className="linkbtn" onClick={tryBroken} type="button">
                Try a broken file
              </button>
            )}
          </div>

          <div role="tablist" aria-label="How to add creators" className="seg">
            <button
              role="tab"
              type="button"
              aria-selected={mode === "file"}
              onClick={() => switchMode("file")}
            >
              Upload Excel
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mode === "manual"}
              onClick={() => switchMode("manual")}
              data-testid="manual-tab"
            >
              Type it in
            </button>
          </div>

          {mode === "manual" && (
            <ManualEntry value={manual} onChange={setManual} disabled={busy} />
          )}

          {mode === "file" && (
            <div
              className={`drop ${over ? "over" : file ? "has" : ""}`}
              role="button"
              tabIndex={0}
              aria-label="Choose or drop an .xlsx roster"
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
                data-testid="file-input"
              />
              {!file ? (
                <>
                  <div className="drop-icon">.xlsx</div>
                  <div className="drop-title">Drop your roster here</div>
                  <div className="drop-sub">
                    or click to browse · Excel .xlsx with Creators and
                    Invitations sheets
                  </div>
                </>
              ) : (
                <div className="file-card">
                  <div className="file-badge">XLSX</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="file-name">{file.name}</div>
                    <div className="drop-sub" style={{ fontSize: 13 }}>
                      {(file.size / 1024).toFixed(1)} KB · ready to check
                    </div>
                  </div>
                  <button
                    className="file-x"
                    aria-label="Remove file"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      setRejection(null);
                      setError(null);
                    }}
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          )}

          <label className="check">
            <input
              type="checkbox"
              checked={fast}
              onChange={(e) => setFast(e.target.checked)}
            />
            <span>
              <span style={{ fontWeight: 600 }}>Fast timers for testing</span>
              <br />
              <span className="muted">
                Real emails: 3 minutes to reply instead of 30, all done in
                about 12 minutes. Simulations (sample with replies): 30-second
                timers.
              </span>
            </span>
          </label>

          <button
            className={`btn big ${busy ? "busy" : ""}`}
            onClick={submit}
            disabled={busy || (mode === "file" ? !file : !manualReady(manual))}
            data-testid={mode === "manual" ? "manual-submit" : undefined}
          >
            {busy && <span className="spinner gl-anim" aria-hidden="true" />}
            {busy
              ? mode === "file"
                ? "Checking file and sending invites…"
                : "Checking details and sending invites…"
              : mode === "file"
                ? "Upload and start outreach"
                : "Check details and start outreach"}
          </button>
          {mode === "manual" && !manualReady(manual) && !busy && (
            <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>
              Add a campaign name, a manager email and at least one creator
              email to start.
            </p>
          )}

          {error && (
            <div className="alert bad" role="alert">
              <div className="alert-title">
                <span className="alert-bang">!</span>
                {error}
              </div>
            </div>
          )}

          {rejection && (
            <>
              <div
                className="alert bad"
                role="alert"
                data-testid={
                  rejection.manual ? "manual-rejected" : "file-rejected"
                }
              >
                <div className="alert-title">
                  <span className="alert-bang">!</span>
                  {rejection.manual
                    ? "Please fix these first. Nothing was sent to anyone."
                    : "The file was rejected. Nothing was sent to creators."}
                </div>
                <ul>
                  {errors.map((e, i) => (
                    <li key={i}>{e.message}</li>
                  ))}
                </ul>
                {!rejection.manual && rejection.campaignId && (
                  <div className="alert-note">
                    {rejection.managerNotified.length
                      ? `We emailed the manager (${rejection.managerNotified.join(", ")}) with this list.`
                      : "No valid manager email was found in the file, so these problems are only shown here."}{" "}
                    <Link
                      href={`/campaigns/${rejection.campaignId}`}
                      style={{ color: "inherit" }}
                    >
                      See details
                    </Link>
                  </div>
                )}
              </div>
              {warnings.length > 0 && (
                <div className="alert warn" style={{ animationDelay: ".12s" }}>
                  <div className="alert-title">
                    {warnings.length} warning{warnings.length > 1 ? "s" : ""}{" "}
                    (didn&apos;t stop the run)
                  </div>
                  <ul>
                    {warnings.map((w, i) => (
                      <li key={i}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        <section className="dark-card" aria-labelledby="how-h">
          <h2 id="how-h" className="h2">
            How it works
          </h2>
          <ol className="rules">
            {RULES.map((r, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                <span>{r}</span>
              </li>
            ))}
          </ol>
          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              paddingTop: 6,
            }}
          >
            <a className="btn lime small" href="/api/template">
              Download template
            </a>
            <a
              className="btn ghost-dark small"
              href="/api/template?kind=sample"
            >
              Download sample with replies
            </a>
          </div>
          <p className="dark-note">
            The sample has an optional Replies sheet, so the whole negotiation
            plays out as an instant simulation.
          </p>
        </section>
      </div>

      <section
        className="glass rise"
        aria-labelledby="runs-h"
        style={{ animationDelay: ".25s", gap: 14 }}
      >
        <h2 id="runs-h" className="h2">
          Recent runs
        </h2>
        {list === null && !listError ? (
          <div className="empty" style={{ padding: 24 }}>
            Loading runs…
          </div>
        ) : listError && !list ? (
          <div className="alert bad">
            <div className="alert-title">Couldn&apos;t load recent runs.</div>
            <button
              className="linkbtn"
              style={{ color: "inherit" }}
              onClick={load}
            >
              Try again
            </button>
          </div>
        ) : !list || list.length === 0 ? (
          <div className="empty">
            <div className="spark" aria-hidden="true">
              ✦
            </div>
            <div className="t">
              No runs yet. Your first one&apos;s a file away.
            </div>
            <div>
              Upload a roster above, or grab the sample with replies to see a
              full run.
            </div>
          </div>
        ) : (
          <div className="run-groups">
            <RunGroup
              title="Actual runs"
              note="Rosters sent to creators by email"
              empty="No actual runs yet. Upload a roster without a Replies sheet to start one."
              runs={list.filter((c) => !c.scripted)}
              defaultOpen
            />
            <RunGroup
              title="Sample runs"
              note="Simulations from a Replies sheet. No email is sent"
              empty="No sample runs yet. Download the sample with replies above to try one."
              runs={list.filter((c) => c.scripted)}
              defaultOpen={!list.some((c) => !c.scripted)}
            />
          </div>
        )}
      </section>
      {toast}
    </main>
  );
}
