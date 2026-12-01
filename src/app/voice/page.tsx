"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceGuide } from "@/lib/voice";

type Sample = { kind: string; label: string; subject: string; body: string; voice: { source: "ai" | "template"; issues: string[]; note?: string } };

type Form = {
  senderName: string;
  signOff: string;
  greeting: string;
  persona: string;
  principles: string;
  avoid: string;
  swaps: string;
  maxWords: number;
  maxExclamations: number;
  maxEmojis: number;
  aiWriting: boolean;
};

const toForm = (v: VoiceGuide): Form => ({
  senderName: v.senderName,
  signOff: v.signOff,
  greeting: v.greeting,
  persona: v.persona,
  principles: v.principles.join("\n"),
  avoid: v.avoid.join("\n"),
  swaps: v.swaps.map((s) => `${s.from} => ${s.to}`).join("\n"),
  maxWords: v.maxWords,
  maxExclamations: v.maxExclamations,
  maxEmojis: v.maxEmojis,
  aiWriting: v.aiWriting,
});

const toPayload = (f: Form) => ({ ...f, principles: f.principles.split("\n"), avoid: f.avoid.split("\n") });

export default function VoicePage() {
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Form | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [previewAi, setPreviewAi] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const preview = useCallback(async (f: Form, ai: boolean) => {
    try {
      if (ai) setBusy("preview");
      const res = await fetch("/api/voice/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ voice: toPayload(f), ai }),
      });
      const json = await res.json();
      if (res.ok) setSamples(json.samples);
    } catch {
      /* preview is best-effort */
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/voice", { cache: "no-store" });
        const json = await res.json();
        const f = toForm(json.voice);
        setForm(f);
        setSaved(f);
        setAiConfigured(json.aiConfigured);
        preview(f, false);
      } catch {
        setLoadError(true);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [preview]);

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    if (!form) return;
    const f = { ...form, [key]: value };
    setForm(f);
    setMsg(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => preview(f, false), 400);
  }

  async function save(reset = false) {
    if (!form) return;
    setBusy(reset ? "reset" : "save");
    try {
      const res = await fetch("/api/voice", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(reset ? { reset: true } : { voice: toPayload(form) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const f = toForm(json.voice);
      setForm(f);
      setSaved(f);
      setPreviewAi(false);
      preview(f, false);
      setMsg({ kind: "ok", text: reset ? "Default restored ✓" : "Saved ✓" });
    } catch (e) {
      setMsg({ kind: "bad", text: e instanceof Error && e.message ? e.message : "Couldn't save. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  const dirty = Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved));
  const offVoice = samples?.filter((s) => s.voice.issues.length).length ?? 0;

  return (
    <main className="page voice-page">
      <header className="page-head">
        <div>
          <h1 className="h-page">Voice guide</h1>
          <p className="lede">How every email sounds. Edit on the left and the sample emails update on the right. Fees, deliverables and deadlines always come from the roster and are never reworded.</p>
        </div>
      </header>

      {loadError ? (
        <div className="alert bad" role="alert">
          <div className="alert-title">
            <span className="alert-bang">!</span>Couldn&apos;t load the voice guide. Refresh to try again.
          </div>
        </div>
      ) : !form ? (
        <div className="empty">Loading the voice guide…</div>
      ) : (
        <div className="split voice-split">
          <section className="glass voice-edit" aria-label="Voice editor">
            <div className="voice-edit-scroll">
            <label className="field">
              Persona
              <textarea rows={3} value={form.persona} onChange={(e) => update("persona", e.target.value)} />
            </label>
            <label className="field">
              <span>
                Principles <span className="hint">One per line</span>
              </span>
              <textarea rows={6} value={form.principles} onChange={(e) => update("principles", e.target.value)} />
            </label>
            <div className="fields2">
              <label className="field">
                Never say
                <textarea className="mono-in" rows={6} value={form.avoid} onChange={(e) => update("avoid", e.target.value)} />
              </label>
              <label className="field">
                Always swap (old =&gt; new)
                <textarea className="mono-in" rows={6} value={form.swaps} onChange={(e) => update("swaps", e.target.value)} />
              </label>
            </div>
            <div className="fields3">
              <label className="field">
                Greeting
                <input type="text" className="mono-in" value={form.greeting} onChange={(e) => update("greeting", e.target.value)} aria-describedby="greet-hint" />
              </label>
              <label className="field">
                Sign-off
                <input type="text" value={form.signOff} onChange={(e) => update("signOff", e.target.value)} />
              </label>
              <label className="field">
                Signed as
                <input type="text" value={form.senderName} onChange={(e) => update("senderName", e.target.value)} />
              </label>
            </div>
            <p id="greet-hint" className="muted" style={{ fontSize: 13, marginTop: -8 }}>
              {"{first}"} becomes the creator&apos;s first name.
            </p>
            <div className="fieldsN">
              <label className="field">
                Max words
                <input type="number" min={40} max={400} value={form.maxWords} onChange={(e) => update("maxWords", Number(e.target.value))} />
              </label>
              <label className="field">
                Max “!”
                <input type="number" min={0} max={5} value={form.maxExclamations} onChange={(e) => update("maxExclamations", Number(e.target.value))} />
              </label>
              <label className="field">
                Max emoji
                <input type="number" min={0} max={3} value={form.maxEmojis} onChange={(e) => update("maxEmojis", Number(e.target.value))} />
              </label>
            </div>
            <button type="button" role="switch" aria-checked={form.aiWriting} className="switch" onClick={() => update("aiWriting", !form.aiWriting)}>
              <span className="track" aria-hidden="true">
                <span className="knob" />
              </span>
              <span>
                <b>AI personalisation</b>
                <span className="muted">
                  Gemini rewrites only the opening and closing lines for each creator. The voice check still runs on every email; if a draft fails it or mentions any number,
                  we send the template instead.{aiConfigured ? "" : " Gemini isn't connected yet, so templates are used."}
                </span>
              </span>
            </button>
            </div>
            <div className="actions voice-actions">
              <button className="btn" onClick={() => save(false)} disabled={!!busy || !dirty}>
                {busy === "save" ? "Saving…" : "Save"}
              </button>
              <button className="btn ghost" onClick={() => save(true)} disabled={!!busy}>
                {busy === "reset" ? "Restoring…" : "Restore default"}
              </button>
              {dirty && <span className="flag warn">Unsaved changes</span>}
              {!dirty && msg && <span className={`flag ${msg.kind}`}>{msg.text}</span>}
              {dirty && msg?.kind === "bad" && <span className="flag bad">{msg.text}</span>}
            </div>
            <p className="muted voice-foot">Each campaign keeps the voice it started with, so editing the guide never changes a conversation already in progress.</p>
          </section>

          <section aria-label="Preview" className="glass voice-preview">
            {samples && <div className={`voice-top ${offVoice ? "bad" : "good"}`}>{offVoice ? `${offVoice} of ${samples.length} emails break the guide` : `All ${samples.length} emails pass the voice check`}</div>}
            <div className="preview-bar">
              <span>Sample creator: Riya Kapoor · standard ₹10,000 / max ₹14,000</span>
              {aiConfigured && (
                <button
                  className="btn ghost small"
                  disabled={!!busy}
                  onClick={() => {
                    setPreviewAi(true);
                    preview(form, true);
                  }}
                >
                  {busy === "preview" ? "Drafting…" : previewAi ? "Redraft with AI" : "Try AI drafts"}
                </button>
              )}
            </div>
            {!samples ? (
              <div className="empty">Rendering samples…</div>
            ) : (
              (() => {
                const s = samples.find((x) => x.kind === active) ?? samples.find((x) => x.voice.issues.length) ?? samples[0];
                const at = samples.indexOf(s);
                return (
                  <>
                    <div role="tablist" aria-label="Sample emails" className="sample-tabs">
                      {samples.map((x) => (
                        <button key={x.kind} role="tab" aria-selected={x.kind === s.kind} className={x.voice.issues.length ? "bad" : "good"} onClick={() => setActive(x.kind)}>
                          {x.label}
                        </button>
                      ))}
                    </div>
                    <div className="sample-scroll">
                      <article key={s.kind} className={`sample ${s.voice.issues.length ? "bad" : ""}`}>
                        <div className="sample-head">
                          <span className="sample-title">{s.label}</span>
                          <span className="tags">
                            <span className={`tag ${s.voice.issues.length ? "off" : "on"}`}>{s.voice.issues.length ? "off-voice" : "on-voice"}</span>
                            <span className="tag">{s.voice.source === "ai" ? "AI-personalised" : "template"}</span>
                          </span>
                        </div>
                        <div className="mail-subj">{s.subject}</div>
                        <p className="mail-body">{s.body}</p>
                        {s.voice.issues.length > 0 && (
                          <ul className="issues">
                            {s.voice.issues.map((x, j) => (
                              <li key={j}>{x}</li>
                            ))}
                          </ul>
                        )}
                        {s.voice.note && <p className="note">{s.voice.note}</p>}
                      </article>
                    </div>
                    <div className="sample-nav">
                      <button className="btn ghost small" disabled={at <= 0} onClick={() => setActive(samples[at - 1].kind)}>
                        ← Previous
                      </button>
                      <span>
                        {at + 1} of {samples.length}
                      </span>
                      <button className="btn ghost small" disabled={at >= samples.length - 1} onClick={() => setActive(samples[at + 1].kind)}>
                        Next →
                      </button>
                    </div>
                  </>
                );
              })()
            )}
          </section>
        </div>
      )}
    </main>
  );
}
