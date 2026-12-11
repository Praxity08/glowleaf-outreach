import { safe, uploadResponse } from "@/lib/api";
import { formIssues, ManualInputError, rosterFromForm } from "@/lib/manual";
import { parseRoster } from "@/lib/roster";
import { createFromUpload, UserError } from "@/lib/runner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Starts a campaign from creators typed into the form. Same checks and responses as an upload. */
export async function POST(req: Request) {
  return safe(async () => {
    const body = await req.json().catch(() => null);
    let roster: Buffer;
    try {
      roster = rosterFromForm(body);
    } catch (e) {
      if (e instanceof ManualInputError) throw new UserError(e.message);
      throw e;
    }
    // The manager is the one at the form, so problems are shown right there: no campaign is
    // created and nobody is emailed until the details pass the same checks as an upload.
    const issues = formIssues(parseRoster(roster).issues);
    if (issues.some((i) => i.level === "error"))
      return Response.json({ ok: false, campaignId: null, issues, managerNotified: [], status: "REJECTED" }, { status: 422 });

    const speed = body?.speed === "fast" ? "fast" : "standard";
    const contactAnyway = Array.isArray(body?.contactAnyway) ? body.contactAnyway.filter((x: unknown): x is string => typeof x === "string") : undefined;
    const res = await createFromUpload("Manual entry", roster, speed, { mode: body?.optOutCheck === "ask" ? "ask" : "skip", contactAnyway });
    return uploadResponse(res, formIssues);
  });
}
