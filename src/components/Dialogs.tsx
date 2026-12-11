"use client";

// The two pop-ups on the start-a-campaign card:
// - FixDialog: the roster was rejected. Shows each problem, where it is and how to fix it, with a
//   box to type the missing value straight in, or a button to upload a corrected file instead.
// - OptOutDialog: someone on the roster asked earlier not to be emailed. Asks, per creator,
//   whether to email them anyway. Nothing is sent until the manager answers.
import { useEffect, useRef, useState } from "react";
import { isFixable, whereOf, WHY_HELD, WHY_HELD_FORM } from "@/lib/issues";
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
  creator_id: "creator_id",
  email: "Creator email",
  standard_fee: "Standard fee (₹)",
  max_fee: "Max fee (₹)",
  invite_id: "invite_id",
  manager_email: "Manager email",
};

const keyOf = (i: Pick<Issue, "sheet" | "row" | "field">) => `${i.sheet}|${i.row}|${i.field}`;

/** A modal <dialog> that opens on mount, closes on Esc, and fades in. */
function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="gl-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // click on the backdrop
      }}
    >
      <div className="gl-dialog-body">{children}</div>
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
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(cells.map((i) => [keyOf(i), i.value ?? ""])));
  const allFilled = cells.every((i) => (values[keyOf(i)] ?? "").trim() !== "");
  const canApply = cells.length > 0 && needsFile.length === 0 && allFilled && !busy;

  return (
    <Modal label="Fix the roster" onClose={onClose}>
      <div className="dlg-head">
        <span className="alert-bang">!</span>
        <div>
          <h2 className="h2" style={{ fontSize: 22 }}>
            {errors.length === 1 ? "1 thing to fix" : `${errors.length} things to fix`} before outreach can start
          </h2>
          <p className="dlg-why">{manual ? WHY_HELD_FORM : WHY_HELD}</p>
        </div>
      </div>

      <ol className="fix-list">
        {errors.map((i, n) => {
          const k = keyOf(i);
          const first = isFixable(i) && cells.find((c) => keyOf(c) === k) === i;
          return (
            <li key={n} className="fix-item">
              <div className="fix-where">{whereOf(i)}</div>
              <div className="fix-msg">{i.message}</div>
              {i.fix && <div className="fix-how">{i.fix}</div>}
              {first ? (
                <label className="field fix-input">
                  <span>{FIELD_LABEL[i.field!] ?? i.field}</span>
                  {i.options?.length ? (
                    <select
                      value={values[k] ?? ""}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                    >
                      <option value="">Choose a creator…</option>
                      {i.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      inputMode={/fee/.test(i.field!) ? "numeric" : i.field!.includes("email") ? "email" : undefined}
                      placeholder={/fee/.test(i.field!) ? "e.g. 12000" : i.field!.includes("email") ? "name@example.com" : ""}
                      value={values[k] ?? ""}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                    />
                  )}
                </label>
              ) : !isFixable(i) ? (
                <div className="fix-tag">Needs a change in the file</div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {needsFile.length > 0 && cells.length > 0 && (
        <p className="dlg-note">
          {needsFile.length === 1 ? "One problem" : `${needsFile.length} problems`} can only be fixed in the file itself, so
          please upload a corrected file.
        </p>
      )}

      <div className="dlg-actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Close
        </button>
        {!manual && (
          <button type="button" className="btn ghost" onClick={onReupload} disabled={busy} data-testid="reupload">
            Upload a corrected file
          </button>
        )}
        {cells.length > 0 && (
          <button
            type="button"
            className={`btn ${busy ? "busy" : ""}`}
            disabled={!canApply}
            data-testid="apply-fixes"
            onClick={() => onSubmit(cells.map((i) => ({ sheet: i.sheet!, row: i.row!, field: i.field!, value: (values[keyOf(i)] ?? "").trim() })))}
          >
            {busy && <span className="spinner gl-anim" aria-hidden="true" />}
            {busy ? "Checking…" : "Use these and start outreach"}
          </button>
        )}
      </div>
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

  return (
    <Modal label="Creators who asked not to be contacted" onClose={onCancel}>
      <div className="dlg-head">
        <span className="alert-bang warn">?</span>
        <div>
          <h2 className="h2" style={{ fontSize: 22 }}>
            {one ? `${people[0].name} asked not to be contacted` : `${people.length} creators asked not to be contacted`}
          </h2>
          <p className="dlg-why">
            {one ? "This creator" : "These creators"} replied to an earlier campaign asking us not to email them again. Nothing
            has been sent yet. Would you still like to email {one ? "them" : "any of them"}?
          </p>
        </div>
      </div>

      <ul className="fix-list">
        {people.map((p) => (
          <li key={p.inviteId} className="fix-item">
            <div className="fix-where">
              {p.inviteId} · {p.email}
            </div>
            <div className="fix-msg">{p.name}</div>
            <div className="fix-how">
              Asked on {day(p.askedAt)}
              {p.campaign ? ` during "${p.campaign}"` : ""}.
            </div>
            {p.reply && <blockquote className="optout-quote">{p.reply}</blockquote>}
            <div role="radiogroup" aria-label={`Email ${p.name}?`} className="seg optout-seg">
              <button
                type="button"
                role="radio"
                aria-checked={!anyway[p.email]}
                onClick={() => setAnyway({ ...anyway, [p.email]: false })}
              >
                Don&apos;t email
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!!anyway[p.email]}
                onClick={() => setAnyway({ ...anyway, [p.email]: true })}
                data-testid={`anyway-${p.inviteId}`}
              >
                Email anyway
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="dlg-actions">
        <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={`btn ${busy ? "busy" : ""}`} disabled={busy} onClick={() => onConfirm(chosen)} data-testid="optout-confirm">
          {busy && <span className="spinner gl-anim" aria-hidden="true" />}
          {busy
            ? "Starting…"
            : chosen.length === 0
              ? `Start without ${one ? "them" : "these creators"}`
              : `Start and email ${chosen.length === people.length && one ? "them" : `${chosen.length} of them`} anyway`}
        </button>
      </div>
    </Modal>
  );
}
