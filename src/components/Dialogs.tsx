"use client";

// The two pop-ups on the start-a-campaign card:
// - FixDialog: the roster was rejected. Shows each problem, where it is and how to fix it, with a
//   box to type the missing value straight in, or a button to upload a corrected file instead.
// - OptOutDialog: someone on the roster asked earlier not to be emailed. Asks, per creator,
//   whether to email them anyway. Nothing is sent until the manager answers.
import { useCallback, useEffect, useState } from "react";
import { isFixable, whereOf } from "@/lib/issues";
import type { CellFix, Issue } from "@/lib/types";

export type OptOutPerson = {
  inviteId: string;
  name: string;
  email: string;
  askedAt: number;
  campaign: string | null;
  reply: string | null;
};

const FIELD_LABEL: Record<string, string> = {
  creator_id: "Creator",
  email: "Creator email",
  standard_fee: "Standard fee (₹)",
  max_fee: "Max fee (₹)",
  invite_id: "New invite ID",
  manager_email: "Manager email",
};

const keyOf = (i: Pick<Issue, "sheet" | "row" | "field">) => `${i.sheet}|${i.row}|${i.field}`;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Stops the page behind the pop-up from scrolling, without the layout jumping when the scrollbar goes. */
function useScrollLock() {
  useEffect(() => {
    const html = document.documentElement;
    const gap = window.innerWidth - html.clientWidth;
    const prev = { overflow: html.style.overflow, paddingRight: html.style.paddingRight, bodyOverflow: document.body.style.overflow };
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    if (gap > 0) html.style.paddingRight = `${gap}px`;
    return () => {
      html.style.overflow = prev.overflow;
      html.style.paddingRight = prev.paddingRight;
      document.body.style.overflow = prev.bodyOverflow;
    };
  }, []);
}

/**
 * A modal <dialog>: fades and lifts in, fades out before it closes (Esc, ×, backdrop or a footer
 * button). Header and footer stay put; only the list in between scrolls.
 */
function Modal({
  label,
  tone,
  title,
  intro,
  onClose,
  footer,
  children,
}: {
  label: string;
  tone: "bad" | "warn";
  title: React.ReactNode;
  intro: React.ReactNode;
  onClose: () => void;
  footer: (close: () => void) => React.ReactNode;
  children: React.ReactNode;
}) {
  // Held in state (not a ref) so the close handler can be handed to the footer during render.
  const [d, setD] = useState<HTMLDialogElement | null>(null);
  useScrollLock();

  useEffect(() => {
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, [d]);

  const close = useCallback(() => {
    if (!d || d.hasAttribute("data-closing")) return;
    if (reducedMotion()) return onClose();
    d.setAttribute("data-closing", "");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onClose();
    };
    d.addEventListener("animationend", (e) => e.target === d && finish(), { once: true });
    setTimeout(finish, 260); // in case animationend never fires
  }, [d, onClose]);

  return (
    <dialog
      ref={setD}
      className="gl-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(); // click on the backdrop
      }}
    >
      <div className="dlg-shell">
        <header className="dlg-head">
          <span className={`dlg-icon ${tone}`} aria-hidden="true">
            {tone === "bad" ? "!" : "?"}
          </span>
          <div className="dlg-titles">
            <h2 className="dlg-title">{title}</h2>
            <p className="dlg-intro">{intro}</p>
          </div>
          <button type="button" className="dlg-x" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="dlg-scroll">{children}</div>
        <footer className="dlg-foot">{footer(close)}</footer>
      </div>
    </dialog>
  );
}

export function FixDialog({
  issues,
  manual,
  busy,
  onSubmit,
  onReupload,
  onClose,
}: {
  issues: Issue[];
  manual: boolean;
  busy: boolean;
  onSubmit: (fixes: CellFix[]) => void;
  onReupload: () => void;
  onClose: () => void;
}) {
  const errors = issues.filter((i) => i.level === "error");
  const fixable = errors.filter(isFixable);
  const needsFile = errors.filter((i) => !isFixable(i));
  // Several problems can point at the same cell (e.g. "no fee" and "max below standard"): one box each cell.
  const cells = [...new Map(fixable.map((i) => [keyOf(i), i])).values()];
  // Start from what's in the file so a typo can be edited, except a pick-list value that isn't on the list.
  const start = (i: Issue) => (i.options && !i.options.includes(i.value ?? "") ? "" : (i.value ?? ""));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(cells.map((i) => [keyOf(i), start(i)])));
  // Counts as fixed only once it's filled in and different from the value that was rejected.
  const isDone = (i: Issue) => {
    const v = (values[keyOf(i)] ?? "").trim();
    return v !== "" && v !== (i.value ?? "").trim();
  };
  const filled = cells.filter(isDone).length;
  const canApply = cells.length > 0 && needsFile.length === 0 && filled === cells.length && !busy;
  const n = errors.length;

  const status =
    needsFile.length > 0
      ? `${needsFile.length === n ? (n === 1 ? "This needs" : "These need") : `${needsFile.length} of ${n} need`} a corrected file`
      : `${filled} of ${cells.length} fixed`;

  return (
    <Modal
      label="Fix the roster"
      tone="bad"
      title={`${n} ${n === 1 ? "thing" : "things"} to fix before outreach starts`}
      intro={
        manual
          ? "Nothing has been sent yet. Outreach only starts once every creator's details pass."
          : "Nothing has been sent to any creator yet. Outreach only starts once the whole roster passes, so everyone gets the right offer."
      }
      onClose={onClose}
      footer={(close) => (
        <>
          <span className={`dlg-status ${needsFile.length ? "bad" : filled === cells.length ? "ok" : ""}`}>{status}</span>
          <div className="dlg-actions">
            {!manual && (
              <button
                type="button"
                className={`btn small ${cells.length && !needsFile.length ? "ghost" : ""}`}
                onClick={onReupload}
                disabled={busy}
                data-testid="reupload"
              >
                Upload a corrected file
              </button>
            )}
            {manual && cells.length === 0 && (
              <button type="button" className="btn small" onClick={close}>
                Back to the form
              </button>
            )}
            {cells.length > 0 && !needsFile.length && (
              <button
                type="button"
                className={`btn small ${busy ? "busy" : ""}`}
                disabled={!canApply}
                data-testid="apply-fixes"
                onClick={() => onSubmit(cells.map((i) => ({ sheet: i.sheet!, row: i.row!, field: i.field!, value: (values[keyOf(i)] ?? "").trim() })))}
              >
                {busy && <span className="spinner gl-anim" aria-hidden="true" />}
                {busy ? "Checking…" : "Apply and start outreach"}
              </button>
            )}
          </div>
        </>
      )}
    >
      <ol className="fix-list">
        {errors.map((i, idx) => {
          const k = keyOf(i);
          const fixHere = isFixable(i) && cells.find((c) => keyOf(c) === k) === i;
          const done = fixHere && isDone(i);
          const id = `fix-${idx}`;
          return (
            <li key={idx} className={`fix-item ${done ? "done" : ""}`}>
              <div className="fix-top">
                <span className="fix-where">{whereOf(i)}</span>
                {!isFixable(i) && <span className="fix-tag">Needs a new file</span>}
                {done && (
                  <span className="fix-check" aria-label="Filled in">
                    ✓
                  </span>
                )}
              </div>
              <div className="fix-msg">{i.message}</div>
              {i.fix && <div className="fix-how">{i.fix}</div>}
              {fixHere && (
                <div className="fix-input">
                  <label htmlFor={id}>{FIELD_LABEL[i.field!] ?? i.field}</label>
                  {i.options?.length ? (
                    <select id={id} className="gl-select" value={values[k] ?? ""} onChange={(e) => setValues({ ...values, [k]: e.target.value })}>
                      <option value="">Choose a creator…</option>
                      {i.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={id}
                      type="text"
                      autoComplete="off"
                      inputMode={/fee/.test(i.field!) ? "numeric" : i.field!.includes("email") ? "email" : undefined}
                      placeholder={/fee/.test(i.field!) ? "e.g. 12000" : i.field!.includes("email") ? "name@example.com" : ""}
                      value={values[k] ?? ""}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}

const day = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function OptOutDialog({
  people,
  busy,
  onConfirm,
  onCancel,
}: {
  people: OptOutPerson[];
  busy: boolean;
  onConfirm: (contactAnyway: string[]) => void;
  onCancel: () => void;
}) {
  const [anyway, setAnyway] = useState<Record<string, boolean>>({});
  const chosen = people.filter((p) => anyway[p.email]).map((p) => p.email);
  const one = people.length === 1;
  const skipped = people.length - chosen.length;

  return (
    <Modal
      label="Creators who asked not to be contacted"
      tone="warn"
      title={one ? `${people[0].name} asked not to be contacted` : `${people.length} creators asked not to be contacted`}
      intro={`${one ? "They" : "Each of them"} replied to an earlier campaign asking us not to email them again. Nothing has been sent yet. Would you still like to email ${one ? "them" : "any of them"}?`}
      onClose={onCancel}
      footer={(close) => (
        <>
          <span className="dlg-status">
            {skipped === 0 ? "Everyone will be emailed" : `${skipped} will be left out`}
          </span>
          <div className="dlg-actions">
            <button type="button" className="btn ghost small" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="button" className={`btn small ${busy ? "busy" : ""}`} disabled={busy} onClick={() => onConfirm(chosen)} data-testid="optout-confirm">
              {busy && <span className="spinner gl-anim" aria-hidden="true" />}
              {busy ? "Starting…" : chosen.length === 0 ? "Start without them" : "Start outreach"}
            </button>
          </div>
        </>
      )}
    >
      <ul className="fix-list">
        {people.map((p) => (
          <li key={p.inviteId} className="fix-item">
            <div className="fix-top">
              <span className="fix-where">{p.inviteId}</span>
            </div>
            <div className="optout-who">
              <span className="fix-msg">{p.name}</span>
              <span className="optout-email">{p.email}</span>
            </div>
            <div className="fix-how">
              Asked on {day(p.askedAt)}
              {p.campaign ? ` during “${p.campaign}”` : ""}
            </div>
            {p.reply && <blockquote className="optout-quote">{p.reply}</blockquote>}
            <div className="optout-ask">
              <span>Still email them?</span>
              <div role="radiogroup" aria-label={`Email ${p.name}?`} className="seg optout-seg">
                <button type="button" role="radio" aria-checked={!anyway[p.email]} onClick={() => setAnyway({ ...anyway, [p.email]: false })}>
                  No
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!!anyway[p.email]}
                  onClick={() => setAnyway({ ...anyway, [p.email]: true })}
                  data-testid={`anyway-${p.inviteId}`}
                >
                  Yes, email them
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
