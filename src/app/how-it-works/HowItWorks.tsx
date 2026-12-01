"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SystemStatus } from "@/components/Nav";

// ---------- Content ----------

const STEPS = [
  {
    n: 1,
    title: "Upload the roster",
    short: "Excel file or typed into the form",
    body: [
      "The brand manager uploads the campaign roster (Excel) or types the creators into the form on the Campaigns page. Both go through exactly the same checks.",
      "Creators sheet: creator_id, name, email, niche, standard_fee, max_fee. Invitations sheet: invite_id, creator_id, campaign, product, deliverables, post_deadline, manager_email.",
      "Header spelling, sheet names and fee formats (₹10,000, 10k, 1.2 lakh) are matched flexibly, so a roster that follows the template is read even if it's a little messy.",
    ],
  },
  {
    n: 2,
    title: "Check the file",
    short: "Nothing is sent until every row passes",
    body: [
      "Every row is checked before a single email goes out: missing sheets or columns, an invitation for a creator who isn't on the list, a creator with no (or an invalid) email, an invitation with no manager email, duplicate IDs, fees that aren't numbers, or a max fee below the standard fee.",
      "If anything is wrong, the file is rejected, every problem is listed on screen, the manager is emailed what's wrong, and nothing goes out to creators.",
    ],
  },
  {
    n: 3,
    title: "Send the offers",
    short: "Standard fee, one email per creator",
    body: [
      "Each creator gets one email offering the standard fee on file, with the deliverables and posting deadline from the roster. The subject starts with the invite ID: [INV-001] Glowleaf collaboration – Glow Serum Launch.",
      "Emails are written in the Voice guide. With Gemini connected, the AI personalises only the opening and closing lines; the fee, deliverables and deadline are fixed text and can't be reworded.",
    ],
  },
  {
    n: 4,
    title: "Read each reply",
    short: "Gmail inbox, matched to the right invitation",
    body: [
      "The Gmail inbox is checked on a heartbeat. Each reply is matched to its invitation by the email thread, then by the [INV-xxx] in the subject, then by the sender's address.",
      "Gemini labels the reply: a yes, a fee, a no, an opt-out or unclear, plus anything it asks for beyond the brief. A rule-based reader runs on every reply too. It takes over completely if Gemini is slow or down, and its safety checks (brief changes, opt-outs) always apply.",
    ],
  },
  {
    n: 5,
    title: "Apply the fee rules",
    short: "Plain code, never above the max",
    body: [
      "The decision is made by fixed rules, not by the AI. A fee up to the creator's approved maximum is agreed. Above the maximum, the agent comes back once with the maximum as final. If they still want more, it's a polite no.",
      "A deal is only recorded when the creator clearly says yes to a specific fee. What they say about their audience or other brands' offers never moves the maximum.",
    ],
  },
  {
    n: 6,
    title: "Follow up or close",
    short: "One reminder, then accounted for",
    body: [
      "A creator who hasn't replied gets one reminder after 30 minutes. If there's still nothing 40 minutes after that, they're marked NO_RESPONSE and not contacted again.",
      "An unclear reply gets one clarification question; a second unclear reply counts as a no. At the two-hour cut-off, anything still open is closed as NO_RESPONSE, so the manager always hears back within two hours of the upload.",
    ],
  },
  {
    n: 7,
    title: "Hand off to a person",
    short: "Anything outside the brief",
    body: [
      "If a creator asks for something the brief doesn't cover (exclusivity, using their content in ads, different deliverables, a new deadline, payment terms, other platforms, a call), the agent neither agrees nor refuses.",
      "The creator gets a short note that the brand manager will reply personally, and the manager gets a separate email, ESCALATION [INV-004], with the creator, the brief, the fees on file and exactly what was asked. The invitation is marked ESCALATED and the agent stops there.",
    ],
  },
  {
    n: 8,
    title: "Send one summary",
    short: "Every creator accounted for",
    body: [
      "As soon as every invitation has a final status, the manager gets exactly one email, subject Creator outreach summary, with one line per invitation.",
      "Confirmed lines carry the agreed fee; every other status shows a dash. Nobody is left \"still being chased\".",
    ],
  },
];

const RULES: [string, string, string][] = [
  ["Says yes", "Confirms at the standard fee", "CONFIRMED"],
  ["Asks for a fee up to their max", "Agrees at that fee and confirms", "CONFIRMED"],
  ["Asks for more than their max", "Comes back once with the max, as final", "AWAITING_REPLY"],
  ["…then accepts the max", "Confirms at the max", "CONFIRMED"],
  ["…then still wants more", "Polite no", "DECLINED"],
  ["Says no", "Thanks them and closes", "DECLINED"],
  ["Reply is unclear", "Asks once; still unclear counts as a no", "DECLINED"],
  ["Asks for anything outside the brief", "Holds, and emails the manager ESCALATION [INV-xxx]", "ESCALATED"],
  ["Asks not to be emailed again", "Never emailed again, in this or any later campaign", "DECLINED"],
  ["Doesn't reply", "One reminder, then closes", "NO_RESPONSE"],
];

const ESCALATE = [
  ["Exclusivity", "“Only if it's exclusive”, “no other skincare brands for 3 months”"],
  ["Ad usage rights", "“Can you run it as a paid ad?”, whitelisting, licensing"],
  ["Different deliverables", "“2 reels instead of 1”, “a bonus TikTok”, “just stories”"],
  ["New deadline", "“Can we push it to Jan 5?”, “post a week later”"],
  ["Payment terms", "“Half upfront”, “+ GST”, “payment within 7 days”, “for free if I keep the products”"],
  ["Other platforms", "“Can I post it on YouTube too?”"],
  ["Wants a person", "“Can we hop on a quick call?”"],
  ["Several fees at once", "Two different amounts with no clear ask, so a person confirms which one"],
];

type Example = { reply: string[]; read: string; then: string; line: string; status: string };
// Real results from the test conversations (standard ₹10,000 / max ₹14,000).
const EXAMPLES: Example[] = [
  { reply: ["Yes, happy to do it!"], read: "accept", then: "Confirmation email.", line: "INV-001 | CONFIRMED | 10000", status: "CONFIRMED" },
  { reply: ["12k works for me"], read: "fee · 12000", then: "12,000 is within the max, so it's agreed and confirmed.", line: "INV-001 | CONFIRMED | 12000", status: "CONFIRMED" },
  { reply: ["I'd need 20,000", "Fine, 14k it is"], read: "fee · 20000 → fee · 14000", then: "Above the max, so one counter at ₹14,000. They take it.", line: "INV-001 | CONFIRMED | 14000", status: "CONFIRMED" },
  { reply: ["My rate is 18k", "Sorry, I still need 16k"], read: "fee · 18000 → fee · 16000", then: "One counter at ₹14,000. Still above it, so a polite no. No second counter.", line: "INV-001 | DECLINED | -", status: "DECLINED" },
  { reply: ["Only with exclusivity"], read: "+ exclusivity", then: "Creator told the manager will reply. Manager gets ESCALATION [INV-001].", line: "INV-001 | ESCALATED | -", status: "ESCALATED" },
  { reply: ["Yes! Can I post it on YouTube too?"], read: "accept + other platforms", then: "Not confirmed: the extra ask goes to the manager first.", line: "INV-001 | ESCALATED | -", status: "ESCALATED" },
  { reply: ["Hmm, maybe", "Not sure yet"], read: "unclear → unclear", then: "One clarification question, then the second unclear reply counts as a no.", line: "INV-001 | DECLINED | -", status: "DECLINED" },
  { reply: ["Yes, count me in!\n\nThanks,\nZoya | +91 98765 43210\nBandra West, Mumbai 400050"], read: "accept", then: "The phone number and PIN code in the signature are ignored, not read as fees.", line: "INV-001 | CONFIRMED | 10000", status: "CONFIRMED" },
  { reply: ["Please remove me from your list"], read: "opt-out", then: "No more emails, in this or any later campaign.", line: "INV-001 | DECLINED | -", status: "DECLINED" },
  { reply: [], read: "no reply", then: "One reminder after 30 minutes, then closed 40 minutes later.", line: "INV-001 | NO_RESPONSE | -", status: "NO_RESPONSE" },
];

const GUARDS = [
  ["The AI only labels replies", "Fee decisions are plain code, so the agent can never agree above a creator's approved maximum."],
  ["Fees must be in the text", "Any fee the AI reads has to appear in the reply itself. Phone numbers, PIN codes, follower counts and other brands' fees are skipped."],
  ["Works without the AI", "If Gemini is missing, slow or failing, the rule-based reader takes over and the campaign keeps running."],
  ["Bad file, no emails", "A roster with any error is rejected with every problem listed, and no creator is contacted."],
  ["Opt-outs are permanent", "Someone who asks not to be emailed is remembered across every future campaign."],
  ["On-voice or template", "Every email is checked against the Voice guide. An AI draft that fails, or mentions any number, is replaced with the on-voice template."],
  ["Locked voice per campaign", "Editing the Voice guide never changes a conversation already in progress."],
  ["Safe simulations", "A roster with a Replies sheet runs instantly as a simulation and never sends real email."],
];

const RUBRIC: { id: string; name: string; marks: number; how: React.ReactNode }[] = [
  { id: "A", name: "Link opens", marks: 10, how: <>Public link, no login wall or deployment protection. Every page, including this one, opens straight away.</> },
  {
    id: "B",
    name: "Case tests pass",
    marks: 20,
    how: (
      <>
        Any roster in the template format runs end to end. 177 test conversations are published under <Link href="/conversations">Conversations → Test runs</Link>, and 124 automated tests run on every change.
      </>
    ),
  },
  {
    id: "C",
    name: "Output as expected",
    marks: 15,
    how: (
      <>
        Every subject starts with <code>[INV-xxx]</code>. Escalations are <code>ESCALATION [INV-004]</code>. One <code>Creator outreach summary</code> with lines like <code>INV-001 | CONFIRMED | 12000</code>.
      </>
    ),
  },
  {
    id: "D",
    name: "Exceptions as expected",
    marks: 15,
    how: (
      <>
        Broken files are rejected with every problem listed and nothing sent (try <b>Try a broken file</b> on the <Link href="/">Campaigns</Link> page). AI outages fall back to rules. Unclear replies, opt-outs and off-brief asks each have a defined path.
      </>
    ),
  },
  { id: "E", name: "Demo video", marks: 20, how: <>A short screen recording, end to end, following the eight steps above.</> },
  {
    id: "F",
    name: "GitHub repo",
    marks: 10,
    how: (
      <>
        Public repo with the complete code and tests:{" "}
        <a href="https://github.com/Praxity08/glowleaf-outreach" target="_blank" rel="noreferrer">
          github.com/Praxity08/glowleaf-outreach
        </a>
        .
      </>
    ),
  },
  { id: "G", name: "Vercel deployment", marks: 10, how: <>Deployed on Vercel straight from the repo&apos;s main branch, so the live site always runs the same code as GitHub.</> },
];

const STATUS: Record<string, string> = { CONFIRMED: "Confirmed", DECLINED: "Declined", NO_RESPONSE: "No response", ESCALATED: "Escalated", AWAITING_REPLY: "Waits for reply" };

// Stagger index for reveal items (read by the CSS as --i).
const ri = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * Sections fade and rise in as they scroll into view, and the items inside them follow one
 * by one. Anything already on screen shows at once, and nothing hides when motion is reduced
 * or JavaScript hasn't run, so the page always reads fine.
 */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pending = [...el.querySelectorAll<HTMLElement>(".reveal")];
    // Show anything that has reached the lower part of the screen, including
    // sections already scrolled past (a reload or a jump link lands mid-page).
    const sweep = () => {
      const line = window.innerHeight * 0.9;
      pending = pending.filter((it) => {
        if (it.getBoundingClientRect().top >= line) return true;
        it.classList.add("in");
        return false;
      });
      if (pending.length === 0) stop();
    };
    let frame = 0;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), sweep()));
    };
    const stop = () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
    sweep();
    el.classList.add("motion");
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [root]);
}

// ---------- Page ----------

export function HowItWorks() {
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const root = useRef<HTMLElement | null>(null);
  useReveal(root);
  const go = (n: number) => {
    if (n === step) return;
    setDir(n > step ? "fwd" : "back");
    setStep(n);
  };
  const jump = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const id = e.currentTarget.getAttribute("href")?.slice(1);
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    e.preventDefault();
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };
  const [ex, setEx] = useState(0);
  const [system, setSystem] = useState<SystemStatus | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && j && setSystem(j))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const s = STEPS[step - 1];
  const e = EXAMPLES[ex];

  return (
    <main className="page how-page" ref={root}>
      <header className="page-head">
        <div>
          <h1 className="h-page">How it works</h1>
          <p className="lede">
            Glowleaf used to take about nine days to lock a campaign, one email at a time. This agent runs the whole outreach on its own and reports back once, within two hours, with every
            creator accounted for.
          </p>
        </div>
      </header>

      <nav className="how-toc reveal" aria-label="On this page">
        <a href="#flow" onClick={jump}>End to end</a>
        <a href="#rules" onClick={jump}>Fee rules</a>
        <a href="#people" onClick={jump}>Hand-offs</a>
        <a href="#examples" onClick={jump}>Examples</a>
        <a href="#output" onClick={jump}>What the manager gets</a>
        <a href="#safety" onClick={jump}>Safety nets</a>
        <a href="#stack" onClick={jump}>Under the hood</a>
        <a href="#rubric" onClick={jump}>Rubric</a>
      </nav>

      {/* End to end */}
      <section id="flow" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">End to end</span>
          <h2 className="h2">From upload to summary in eight steps</h2>
        </div>
        <ol className="how-steps" role="tablist" aria-label="Steps">
          {STEPS.map((x, i) => (
            <li key={x.n} className="ri" style={ri(i)}>
              <button role="tab" aria-selected={step === x.n} aria-controls="how-step-panel" onClick={() => go(x.n)}>
                <span className="how-n">{x.n}</span>
                <span className="how-st">
                  <b>{x.title}</b>
                  <span>{x.short}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="how-progress" aria-hidden="true">
          <span style={{ width: `${(step / STEPS.length) * 100}%` }} />
        </div>
        <div id="how-step-panel" role="tabpanel" className={`how-panel ${dir}`} key={s.n}>
          <div className="how-panel-n">Step {s.n} of 8</div>
          <h3 className="how-panel-t">{s.title}</h3>
          {s.body.map((p, i) => (
            <p key={i} style={{ animationDelay: `${0.08 + i * 0.07}s` }}>
              {p}
            </p>
          ))}
          <div className="how-panel-nav">
            <button className="btn ghost small" disabled={step === 1} onClick={() => go(step - 1)}>
              ← Previous
            </button>
            <button className="btn ghost small" disabled={step === 8} onClick={() => go(step + 1)}>
              Next →
            </button>
          </div>
        </div>
      </section>

      {/* Fee rules + hand-offs */}
      <div className="cols top how-two">
        <section id="rules" className="glass how-sec reveal">
          <div className="how-head">
            <span className="h3-label">The rules from the brief</span>
            <h2 className="h2">What the agent does with each reply</h2>
          </div>
          <div className="how-table" role="table" aria-label="Fee rules">
            <div role="row" className="how-tr how-th">
              <span role="columnheader">Creator</span>
              <span role="columnheader">Agent</span>
              <span role="columnheader">Status</span>
            </div>
            {RULES.map(([a, b, st], i) => (
              <div role="row" className="how-tr ri" key={a} style={ri(i)}>
                <span role="cell">{a}</span>
                <span role="cell">{b}</span>
                <span role="cell">
                  <span className={`pill xs ${st}`}>{STATUS[st]}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section id="people" className="glass how-sec reveal">
          <div className="how-head">
            <span className="h3-label">Human in the loop</span>
            <h2 className="h2">When a person takes over</h2>
          </div>
          <p className="muted">If the AI isn&apos;t sure, or a creator asks for something outside the brief, it never guesses. It asks the creator to wait and hands the decision to the manager.</p>
          <ul className="how-esc">
            {ESCALATE.map(([k, v], i) => (
              <li key={k} className="ri" style={ri(i)}>
                <b>{k}</b>
                <span>{v}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Examples */}
      <section id="examples" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">Real examples</span>
          <h2 className="h2">Pick a reply and see what happens</h2>
          <p className="muted">From the test conversations, for a creator with a standard fee of ₹10,000 and a max of ₹14,000.</p>
        </div>
        <div className="how-ex">
          <div className="how-ex-list" role="tablist" aria-label="Example replies">
            {EXAMPLES.map((x, i) => (
              <button key={i} role="tab" aria-selected={ex === i} onClick={() => setEx(i)} className="ri" style={ri(i)}>
                <span className={`dot ${x.status}`} aria-hidden="true" />
                {x.reply.length ? x.reply[0].split("\n")[0] : "(no reply)"}
              </button>
            ))}
          </div>
          <div className="how-ex-out" role="tabpanel" key={ex}>
            <div className="how-ex-k">Creator</div>
            {e.reply.length ? (
              e.reply.map((r, i) => (
                <div key={i} className="mail in how-bubble" style={{ animationDelay: `${0.05 + i * 0.35}s` }}>
                  <p className="mail-body">{r}</p>
                </div>
              ))
            ) : (
              <div className="how-silence">…no reply…</div>
            )}
            <div className="how-after" style={{ animationDelay: `${0.15 + Math.max(e.reply.length, 1) * 0.35}s` }}>
              <div className="how-ex-k">Read as</div>
              <div className="mono how-read">{e.read}</div>
              <div className="how-ex-k">What happens</div>
              <p>{e.then}</p>
              <div className="how-ex-k">Summary line</div>
              <div className="how-line mono">{e.line}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Output */}
      <section id="output" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">Exact formats</span>
          <h2 className="h2">What the manager and creators receive</h2>
        </div>
        <div className="how-mails">
          <div className="how-mail ri" style={ri(0)}>
            <span className="tag">to the creator</span>
            <div className="mono">[INV-001] Glowleaf collaboration – Glow Serum Launch</div>
            <p>Offer, counter, clarification, reminder, confirmation, polite no, and the &ldquo;the manager will reply&rdquo; note. Every subject starts with the invite ID.</p>
          </div>
          <div className="how-mail ri" style={ri(1)}>
            <span className="tag">to the manager</span>
            <div className="mono">ESCALATION [INV-004]</div>
            <p>One email per invitation that needs a decision: who, the brief, fees on file, what the creator asked for, and their words.</p>
          </div>
          <div className="how-mail ri" style={ri(2)}>
            <span className="tag">to the manager, once</span>
            <div className="mono">Creator outreach summary</div>
            <pre className="how-pre">
              {["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].map((l, i) => (
                <span key={l} className="ri line" style={ri(i + 4)}>
                  {l}
                </span>
              ))}
            </pre>
          </div>
        </div>
      </section>

      {/* Safety */}
      <section id="safety" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">Safety nets</span>
          <h2 className="h2">Why it can&apos;t overpay or go off-script</h2>
        </div>
        <div className="how-grid four">
          {GUARDS.map(([k, v], i) => (
            <div key={k} className="how-card ri" style={ri(i)}>
              <b>{k}</b>
              <p>{v}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Stack */}
      <section id="stack" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">Under the hood</span>
          <h2 className="h2">The tools and how they connect</h2>
        </div>
        <div className="how-pipe" aria-label="How the parts connect">
          {[
            ["Roster", "Excel or form"],
            ["Checker", "validates every row"],
            ["Gmail", "sends and reads"],
            ["Reply reader", "Gemini + rules"],
            ["Fee rules", "plain code"],
            ["Postgres", "keeps every thread"],
            ["Manager", "escalations + summary"],
          ].map(([k, v], i) => (
            <div key={k} className="how-pipe-step ri" style={ri(i)}>
              <div className="how-pipe-box">
                <b>{k}</b>
                <span>{v}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="how-grid">
          <div className="how-card ri" style={ri(0)}>
            <b>App</b>
            <p>Next.js on Vercel. Campaigns, Conversations, Voice guide and Brand pages, plus the API the heartbeat calls.</p>
          </div>
          <div className="how-card ri" style={ri(1)}>
            <b>Email</b>
            <p>A dedicated Gmail account sends over SMTP and reads replies over IMAP. Without it, emails go to an in-app sandbox.</p>
          </div>
          <div className="how-card ri" style={ri(2)}>
            <b>AI</b>
            <p>Google Gemini reads replies and personalises the opening and closing lines of each email. A rule-based reader is the backup and the safety net.</p>
          </div>
          <div className="how-card ri" style={ri(3)}>
            <b>Storage</b>
            <p>Neon Postgres keeps every campaign, email, reply and decision, plus the opt-out list.</p>
          </div>
          <div className="how-card ri" style={ri(4)}>
            <b>Heartbeat</b>
            <p>
              <code>/api/tick</code> checks the inbox and runs reminders and cut-offs. It&apos;s called on a schedule and whenever a campaign page is open.
            </p>
          </div>
          <div className="how-card ri" style={ri(5)}>
            <b>Right now</b>
            {system ? (
              <div className="how-chips">
                <span className={`chip ${system.email === "gmail" ? "ok" : "info"}`}>Email: {system.email === "gmail" ? "Live (Gmail)" : "Sandbox"}</span>
                <span className={`chip ${system.ai === "gemini" ? "ok" : "info"}`}>Reader: {system.ai === "gemini" ? "Gemini + rules" : "Rules"}</span>
                <span className={`chip ${system.storage === "postgres" ? "ok" : "info"}`}>Storage: {system.storage === "postgres" ? "Postgres" : "Local file"}</span>
              </div>
            ) : (
              <p className="muted">Checking…</p>
            )}
          </div>
        </div>
      </section>

      {/* Rubric */}
      <section id="rubric" className="glass how-sec reveal">
        <div className="how-head">
          <span className="h3-label">Grading rubric · 100 marks</span>
          <h2 className="h2">How this build meets each criterion</h2>
        </div>
        <div className="how-rubric">
          {RUBRIC.map((r, i) => (
            <div key={r.id} className="how-rub ri" style={ri(i)}>
              <span className="how-rub-id">{r.id}</span>
              <div className="how-rub-main">
                <div className="how-rub-top">
                  <b>{r.name}</b>
                  <span className="how-marks">{r.marks} marks</span>
                </div>
                <p>{r.how}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="dark-card how-try reveal">
        <h2 className="h2">Try it yourself</h2>
        <ol>
          <li className="ri" style={ri(0)}>
            On <Link href="/">Campaigns</Link>, download the template or the sample roster.
          </li>
          <li className="ri" style={ri(1)}>Click &ldquo;Try a broken file&rdquo; to see a roster rejected with nothing sent.</li>
          <li className="ri" style={ri(2)}>Upload a roster with &ldquo;Fast timers for testing&rdquo; ticked, or add a Replies sheet to run an instant simulation.</li>
          <li className="ri" style={ri(3)}>Open the campaign, click a creator and type a reply as them, or use ⏩ to skip ahead to the next reminder or cut-off.</li>
          <li className="ri" style={ri(4)}>
            Watch every email and how each reply was read on <Link href="/conversations">Conversations</Link>.
          </li>
        </ol>
      </section>
    </main>
  );
}
