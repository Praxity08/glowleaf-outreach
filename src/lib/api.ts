import { emailMode, geminiConfig } from "./config";
import { campaignNow } from "./engine";
import { nextTimer, UserError } from "./runner";
import { getStore, LockBusyError } from "./store";
import type { Campaign } from "./types";

/** Wraps a route so any failure becomes a clear JSON error instead of a crash. */
export async function safe(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof LockBusyError) return Response.json({ error: e.message }, { status: 503 });
    console.error(e);
    return Response.json({ error: "Something went wrong on our side. Nothing was lost; please try again." }, { status: 500 });
  }
}

export function systemStatus() {
  return {
    email: emailMode(),
    ai: geminiConfig() ? "gemini" : "rules",
    storage: getStore().kind,
  };
}

export function campaignView(c: Campaign) {
  return {
    campaign: c,
    clock: campaignNow(c),
    nextTimerAt: c.status === "ACTIVE" ? nextTimer(c) : null,
    system: systemStatus(),
  };
}
