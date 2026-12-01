import { after } from "next/server";
import { safe, systemStatus } from "@/lib/api";
import { createFromUpload, tick, UserError } from "@/lib/runner";
import { getStore } from "@/lib/store";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET() {
  return safe(async () => {
    after(() => tick().catch((e) => console.error("tick failed", e)));
    return Response.json({ campaigns: await getStore().listCampaigns(60), system: systemStatus() });
  });
}

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  return safe(async () => {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new UserError("Please upload the roster as a file (multipart form with a 'file' field).");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") throw new UserError("No file was uploaded. Choose the roster Excel file first.");
    if (file.size === 0) throw new UserError("The uploaded file is empty.");
    if (file.size > MAX_BYTES) throw new UserError("The file is larger than 5 MB. Please upload the roster only.");
    const speed = form.get("speed") === "fast" ? "fast" : "standard";
    const buf = Buffer.from(await file.arrayBuffer());
    const res = await createFromUpload(file.name || "roster.xlsx", buf, speed);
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
