import { safe } from "@/lib/api";
import { ManualInputError, rosterFromForm } from "@/lib/manual";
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
    const issues = parseRoster(roster).issues;
    if (issues.some((i) => i.level === "error"))
      return Response.json({ ok: false, campaignId: null, issues, managerNotified: [], status: "REJECTED" }, { status: 422 });

    const speed = body?.speed === "fast" ? "fast" : "standard";
    const res = await createFromUpload("Manual entry", roster, speed);
    return Response.json(
      {
        ok: res.ok,
        campaignId: res.campaign.id,
        issues: res.campaign.issues,
        managerNotified: res.ok ? [] : res.managerNotified,
        status: res.campaign.status,
      },
      { status: res.ok ? 201 : 422 },
    );
  });
}
