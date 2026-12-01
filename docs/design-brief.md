# Design brief: Glowleaf Creator Outreach (redesign)

## 1. What this is
A web tool for **Glowleaf**, a direct-to-consumer skincare brand from Mumbai. A brand manager uploads an Excel roster of creators for a campaign. An AI agent then:
- emails every creator
- negotiates fees within approved limits
- escalates anything outside the brief
- reports back once with every creator confirmed or accounted for

Today this takes ~9 days by hand. The tool's promise is **"Lock creator collabs in hours, not days."**

Redesign the interface so it feels like a **fun, youth-first skincare brand** while staying calm, clear and trustworthy, because it handles money and real emails.

## 2. Who uses it
- **Brand manager (primary):** uploads the roster and checks progress. They want to know at a glance who is confirmed, who is still being chased, and what needs their decision.
- **Evaluator / demo viewer:** opens the public link with no login, uploads a test file and checks the results are correct. They must understand the screen in seconds.

## 3. Brand identity (keep)
- **Tagline:** "Glow, unfiltered."
- **Personality:** playful not childish · honest not preachy · warm not gushing · confident not pushy.
- **Logo:** a green leaf on a lime circle ("the glow") with a small peach 4-point sparkle, beside a lowercase **glowleaf** wordmark.
- **Fonts:** Bricolage Grotesque (headlines, wordmark, big numbers) and DM Sans (everything else). Monospace for invite IDs, subjects and the summary.

**Palette.** Every text pairing must meet WCAG AA (4.5:1).

| Token | Hex | Role |
|---|---|---|
| Leaf | `#0B7A4B` | Primary buttons (white text, 5.4:1), links |
| Lime Glow | `#C8F169` | Signature highlight, confirmed |
| Peach Fizz | `#FF8F6B` | Decoration only, never text |
| Lilac Dew | `#CDB8FF` | Waiting / in progress |
| Sunbeam | `#FFD25A` | Escalated / needs the manager |
| Cream | `#FFF8EE` | Page background |
| Ink | `#17211B` | Text |
| Moss | `#5B6B61` | Secondary text |

**Status colours** (used everywhere a status appears, always with a text label, never colour alone):

| Status | Background | Text |
|---|---|---|
| CONFIRMED | `#E3F8B8` | `#0A5C38` |
| AWAITING_REPLY ("Waiting") | `#EEE7FF` | `#4B36A8` |
| ESCALATED | `#FFF0C2` | `#7A5300` |
| DECLINED | `#FFE3D9` | `#A3381B` |
| NO_RESPONSE | `#EEEAE3` | `#4D4A45` |

## 4. Screens to design

### A. Home / Upload (`/`)
- **Header:** logo, nav (Campaigns · Voice guide · Brand), and two small status chips: "Email: Sandbox / Live (Gmail)" and "Reply reader: Rules / Gemini + rules".
- **Hero:** headline and a one-line explanation.
- **Upload card:**
  - drag-and-drop zone for `.xlsx` (shows the file name and size once picked)
  - "Fast demo timers" checkbox (30-second timers instead of 30 minutes)
  - primary button "Upload and start outreach", with a busy state: "Checking file and sending invites…"
- **File rejected state (important):** a red alert reading "The file was rejected. Nothing was sent to creators." It lists every problem, e.g. "Invitation INV-002 is for creator 'C099', who isn't on the Creators sheet.", then a line saying whether the manager was emailed. Warnings that didn't stop the run appear separately, in amber.
- **"How it works" card:** the 6 negotiation rules in plain words, plus two download buttons: "Download template" and "Download sample with replies".
- **Recent runs table:** campaign name (with a "simulation" tag), file, started, status pill (In progress / Complete / File rejected), and an outcome line like "2 confirmed · 2 declined · 1 no response · 1 escalated". It needs an empty state.

### B. Campaign detail (`/campaigns/[id]`): the most important screen
- **Header:** campaign title; file, start time and mode (standard / fast timers, simulation, sandbox); overall status pill.
- **Five stat tiles:** Confirmed, Declined, No response, Escalated, Waiting, each tinted in its status colour.
- **While active:** a bar showing "Still being chased: N · next automatic step in 12 min · elapsed +18m of the 2-hour window", with buttons "Check inbox now" and "Skip wait ⏩".
- **Creator outreach summary card:** the hero of the finished state. A monospace block in exactly this format, which must not be restyled into a table:
  ```
  INV-001 | CONFIRMED | 14000
  INV-002 | DECLINED | -
  INV-003 | NO_RESPONSE | -
  INV-004 | ESCALATED | -
  ```
  Before completion it shows "The summary is emailed once every invitation is resolved. N still open."
- **Tabs:** Invitations · All emails · Activity log.
- **Invitations tab:** a table on the left (invite ID, creator name + email, fees "standard / max" with "Agreed 14000" when confirmed, status pill). Clicking a row opens a detail panel on the right with:
  - **Facts:** campaign, deliverables, deadline, manager, fee on the table, and a plain-English "where it stands" line (e.g. "Creator asked for 25000, above the maximum. Countered once at 15000 (final).").
  - **Simulate a reply (only while waiting):** quick-reply chips ("Yes, happy to do it!", "My rate is 25k…", "I'd want exclusivity…", "Hmm, maybe…", "Not interested", "Please stop emailing me"), a textarea, and a "Send as creator reply" button. Afterwards it shows how the reply was read, e.g. "Read as: propose_fee (25000)".
  - **Conversation:** the email thread. Outbound emails show the subject (monospace, always starting `[INV-001]`), recipient, type (offer / counter / reminder / confirm / escalation…), an "on-voice / off-voice" tag, a delivery tag (sandbox / sent / failed), and the time since start (+6m). Inbound creator replies must look clearly different from outbound emails.
- **All emails tab:** every email, newest first, same email card.
- **Activity log:** a timeline of time, invite ID and event text.
- **Rejected campaign state:** the problem list, plus the email that was sent to the manager.

### C. Voice guide (`/voice`)
Two columns: an editor and a live preview.
- **Editor:** persona (textarea), principles (one per line), "Never say" list, "Always swap (old => new)", greeting (`Hey {first}!`), sign-off, signed as, max words, max exclamation marks, max emoji, and an "AI personalisation" toggle with a short explanation. Buttons: Save, Restore default, and an "Unsaved changes" hint.
- **Preview:** 8 sample emails (first offer, reminder, counter, clarification, confirmation, polite no, closing, escalation note). Each has "on-voice / off-voice" and "template / AI-personalised" tags and lists any voice problems in red. The top line reads "All emails pass the voice check" or "N emails break the guide".

### D. Brand (`/brand`)
A one-page brand sheet:
- dark hero with the logo and tagline
- who we're for
- the logo and its usage note
- 4 personality cards (this, not that)
- palette swatches showing hex, role and contrast
- status colours
- type specimen
- how we sound

## 5. Components needed
Wordmark, nav, status chip, primary / ghost / small buttons (pill-shaped), file drop zone, alert (error / warning / success), status pill (5 states), stat tile, summary block (monospace), data table with a selected row, detail panel, email card (outbound and inbound variants, with tags), quick-reply chips, textarea, tabs, activity timeline, form fields (input, textarea, number, checkbox, toggle), colour swatch card, personality card. Every list needs empty, loading and error states.

## 6. Hard constraints
- **No login, sign-up or splash gate.** The first screen is the working tool.
- **Exact text formats stay exact:** the summary lines, email subjects starting with `[INV-xxx]`, `ESCALATION [INV-004]`, and `Creator outreach summary`. Show them in monospace and never reword them.
- **Trust before flair.** Money, statuses and "nothing was sent" messages must be unmistakable. The playful touches (highlighter strokes, sparkles, sticker-style pills) belong in headers, empty states and accents, not in data.
- **Phone width:** works at 375px with 16px side gutters and no horizontal page scroll. The Invitations table + detail panel stacks on mobile.
- **Accessibility:** AA contrast, visible focus states, status never shown by colour alone, keyboard-usable drop zone and tabs.
- **Light theme only** (warm cream background). Keep it simple to build: plain CSS with the tokens above, no heavy illustration.

## 7. What to deliver
High-fidelity designs for screens A–D at desktop (1280px) and mobile (375px), including:
- Campaign detail in three states: in progress, complete, and file rejected
- the upload "file rejected" alert
- a component sheet with all states
- updated CSS tokens if any colour changes (re-check AA contrast)
