import type { Timing } from "./types";

const MIN = 60_000;

/**
 * Standard timers keep every campaign inside the owner's two-hour window:
 * reminder after 30 min of silence, NO_RESPONSE 40 min after the reminder,
 * and a hard stop at 110 min that closes anything still open.
 */
export const STANDARD_TIMING: Timing = {
  reminderAfterMs: 30 * MIN,
  noResponseAfterMs: 40 * MIN,
  hardStopMs: 110 * MIN,
};

/** Fast timers for demos: same rules, seconds instead of minutes. */
export const FAST_TIMING: Timing = {
  reminderAfterMs: 30_000,
  noResponseAfterMs: 30_000,
  hardStopMs: 4 * MIN,
};

/**
 * Fast timers when real emails go out: a person has to find the email (sometimes in spam)
 * and reply, which 30 seconds doesn't allow. Same rules, still done in about 12 minutes.
 */
export const FAST_LIVE_TIMING: Timing = {
  reminderAfterMs: 3 * MIN,
  noResponseAfterMs: 4 * MIN,
  hardStopMs: 12 * MIN,
};

export const BRAND = "Glowleaf";
export const SENDER_NAME = "Glowleaf Partnerships";

export function gmailConfig() {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  if (!user || !pass) return null;
  return { user, pass };
}

export function emailMode(): "gmail" | "sandbox" {
  return gmailConfig() ? "gmail" : "sandbox";
}

export function geminiConfig() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash,gemini-3.8-flash")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return { key, models };
}

export function senderAddress(): string {
  return gmailConfig()?.user ?? "outreach@glowleaf.sandbox";
}
