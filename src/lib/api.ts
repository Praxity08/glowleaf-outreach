import { emailMode, geminiConfig } from "./config";
import { campaignNow } from "./engine";
import { nextTimer, UserError, type UploadResult } from "./runner";
import { getStore, LockBusyError } from "./store";
import type { Campaign, Issue } from "./types";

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

/**
 * One response shape for uploads and the typed-in form:
 * 201 started · 422 rejected (issues, and who was emailed about it) · 409 needs a decision about creators who opted out.
 */
export function uploadResponse(res: UploadResult, reword: (i: Issue[]) => Issue[] = (i) => i): Response {
  if ("needsDecision" in res)
    return Response.json({ ok: false, campaignId: null, needsDecision: true, optedOut: res.optedOut, issues: reword(res.issues), status: "NEEDS_DECISION" }, { status: 409 });
  return Response.json(
    {
      ok: res.ok,
      campaignId: res.campaign.id,
      issues: reword(res.campaign.issues),
      managerNotified: res.ok ? [] : res.managerNotified,
      status: res.campaign.status,
    },
    { status: res.ok ? 201 : 422 },
  );
}
