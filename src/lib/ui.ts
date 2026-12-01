// Display helpers shared by the client pages. Labels only; the stored values (CONFIRMED, etc.) never change.
export const STATUS_LABEL: Record<string, string> = {
  AWAITING_REPLY: "Waiting",
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  NO_RESPONSE: "No response",
  ESCALATED: "Escalated",
  ACTIVE: "In progress",
  COMPLETE: "Complete",
  REJECTED: "File rejected",
};

export const STAT_ORDER = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED", "AWAITING_REPLY"] as const;

export const KIND_LABEL: Record<string, string> = {
  offer: "offer",
  reminder: "reminder",
  counter: "counter",
  clarify: "clarification",
  confirm: "confirmation",
  decline: "polite no",
  close: "closing",
  escalation_hold: "holding",
  escalation: "escalation",
  summary: "summary",
  file_error: "rejection",
  creator_reply: "reply",
};

const fmtNum = new Intl.NumberFormat("en-IN");
export const money = (n: number) => fmtNum.format(n);

/** Minutes since the campaign started, as "+18m" or "+2h 1m". */
export function sinceStart(start: number, at: number) {
  const m = Math.max(0, Math.round((at - start) / 60000));
  if (m < 60) return `+${m}m`;
  return `+${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
}

export function duration(ms: number) {
  if (ms <= 0) return "a moment";
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s}s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function shortDate(ms: number, withYear = false) {
  const d = new Date(ms);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
  return `${day}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

export function ago(ms: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w)) // "Leela · lol no" → "LL", not "L·"
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

export const AVATAR_BG = ["#C8F169", "#CDB8FF", "#FFD25A", "#FF8F6B", "#E3F8B8", "#EEE7FF"];

export const delay = (i: number) => ({ animationDelay: `${Math.min(i, 12) * 0.045}s` });
