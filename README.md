# Glowleaf Creator Outreach

An email agent for Glowleaf Skincare. The brand manager uploads a campaign roster (Excel). The agent emails every creator, negotiates within each creator's approved fee, escalates anything outside the brief, and sends the manager one summary when every invitation is resolved, within two hours of the upload.

## What it does

| Situation | Agent's action |
|---|---|
| Roster has a missing sheet, unknown creator, creator with no email, invitation with no manager email (or other broken data) | Rejects the file, shows every problem on screen, emails the manager. **Nothing goes to creators.** |
| First contact | Offers the creator's **standard fee** |
| Creator asks for more, up to their **max fee** | Agrees and confirms at the asked fee |
| Creator asks for more than max | Counters **once** at max (final), whatever they say about audience or other offers |
| Still above max after the counter | Polite no → `DECLINED` |
| Asks for anything the brief doesn't cover: exclusivity, ad usage rights, different deliverables, a new deadline, payment terms, other platforms, a call, or several fees at once | Neither agrees nor refuses; tells the creator the manager will reply; emails the manager `ESCALATION [INV-xxx]` → `ESCALATED` |
| Reply is unclear | Asks once for clarification; still unclear → `DECLINED` |
| No reply | One reminder (after 30 min); still nothing 40 min later → `NO_RESPONSE`; hard stop at 110 min |
| "Stop emailing me" | Never emailed again, in this or any later campaign → `DECLINED` |
| Everything resolved | One email to the manager: subject `Creator outreach summary`, one line per invitation: `INV-001 \| CONFIRMED \| 12000` |

Every creator email's subject starts with the invite ID, e.g. `[INV-001] Glowleaf collaboration – Glow Serum Launch`.

**Guardrails.** The AI only *labels* replies (accept / fee / decline / unsubscribe / unclear, plus extra requests). The fee rules are plain code, so the agent can never agree above the max. A fee the AI reads must appear in the reply text. If Gemini is missing, slow or failing, a rule-based reader takes over and the run continues.

## Brand identity

The brief gives no brand guidelines, so Glowleaf is treated as a **fun, youth-first skincare brand** (it grows through creators), with the tagline **"Glow, unfiltered."** The full identity is on the `/brand` page and in `src/lib/brand.ts`: audience, personality (playful not childish, honest not preachy, warm not gushing, confident not pushy), logo, and fonts (Bricolage Grotesque for headlines, DM Sans for text, DM Mono for invite IDs, subjects and the summary). The interface follows the Claude Design handoff (`docs/design-brief.md`): glass cards, a hover-reveal navigation pill, and status colours that always come with a text label.

Palette (every text pairing meets WCAG AA contrast): Leaf `#0B7A4B`, Lime Glow `#C8F169`, Peach Fizz `#FF8F6B` (decoration only), Lilac Dew `#CDB8FF`, Sunbeam `#FFD25A`, Cream `#FFF8EE`, Ink `#17211B`, Moss `#5B6B61`.

## Voice guide

Every creator email is written to the **Voice guide** (`/voice` in the app, `src/lib/voice.ts`): a persona, principles, never-say phrases, word swaps, sign-off, word limit and exclamation limit. It is editable in the app, with a live preview of every email type.

- **Consistency:** all creator emails share one greeting, sign-off and subject pattern, and each email is checked against the guide before sending. The result shows as an *on-voice* / *off-voice* tag on each email.
- **Genuine, personal wording:** with Gemini connected, the AI rewrites only the opening and closing lines for each creator. The details block (fee, deliverables, deadline), greeting and sign-off are fixed. A draft that contains any number, mentions money, adds deal-changing words ("negotiable", agreeing to exclusivity…) or breaks the guide is discarded, and the on-voice template is sent instead.
- **Stable per campaign:** each campaign keeps the guide it started with, so editing the guide never changes a conversation in progress.
- Manager emails (`ESCALATION [INV-xxx]`, `Creator outreach summary`, file errors) stay plain and fixed-format.

## Input format

Use the template (download it from the app):

- **Creators:** `creator_id, name, email, niche, standard_fee, max_fee`
- **Invitations:** `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email` (an optional `product` column is also read)

Header spelling, sheet names, and fee formats (`₹10,000`, `10k`) are matched flexibly.

**Optional `Replies` sheet** (`invite_id, reply`): if present, the file runs as an instant simulation. The replies are processed in order, time is fast-forwarded through reminders, and the summary is produced at once. No real emails are sent in this mode.

## Testing in the app

- **Simulate a reply:** open a campaign, click an invitation, then type the creator's reply or pick a quick example.
- **Skip wait ⏩:** jumps to the next timer (reminder / no-response) instead of waiting.
- **Fast timers for testing:** a checkbox at upload. Simulations use 30-second timers; campaigns that send real email use 3-minute timers (done in about 12 minutes) so a person has time to reply.
- **Try a broken file:** a link on the upload card that loads a roster with three mistakes, to show the rejection path (nothing is sent to creators).
- **How it works** (`/how-it-works`): the whole flow end to end, the fee rules, when a person takes over, real example replies, the exact output formats, the safety nets, the tools, and how the build meets each grading criterion.
- **Conversations** (`/conversations`): every email sent to each creator and every reply received, grouped by campaign, with search and status filters. Each creator reply shows how it was read (e.g. `propose_fee (25000)`).

## Running locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # rules, validation and end-to-end tests
```

With no environment variables set, emails go to an in-app **sandbox** (shown on the campaign page), replies are read by the rule-based reader, and data is stored in `.data/db.json`.

## Environment variables (Vercel)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string (tables are created automatically) |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Dedicated Gmail account + App Password: real sending (SMTP) and reading replies (IMAP) |
| `GEMINI_API_KEY` | Enables the Gemini reply reader (falls back to rules without it) |
| `GEMINI_MODELS` | Optional, comma-separated model list to try in order |

Reminders, no-response timers and reading Gmail replies run on a heartbeat, `GET /api/tick`. A GitHub Actions schedule (`.github/workflows/tick.yml`) calls it every 5 minutes, `vercel.json` adds a once-a-day backup (the most the Vercel Hobby plan allows), and an open campaign page also checks while it is open. For minute-level timing, point a free service like cron-job.org at the same URL.

## Structure

- `src/lib/roster.ts` – Excel parsing and validation
- `src/lib/classify.ts` – reply reader (Gemini + rule-based fallback and guardrails)
- `src/lib/engine.ts` – negotiation rules, timers, summary (pure, unit-tested)
- `src/lib/emails.ts` – every email template and subject
- `src/lib/voice.ts` – voice guide, word swaps and the voice checker
- `src/lib/writer.ts` – AI drafting in the voice, with guardrails and template fallback
- `src/lib/runner.ts` – upload → offers → replies/timers → summary, inbox matching
- `src/lib/mailer.ts` – Gmail SMTP/IMAP or sandbox
- `src/lib/store.ts` – Postgres or local JSON storage, locking
