import { after } from "next/server";
import { campaignView, safe } from "@/lib/api";
import { tick, UserError } from "@/lib/runner";
import { getStore } from "@/lib/store";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return safe(async () => {
    const { id } = await params;
    const c = await getStore().getCampaign(id);
    if (!c) throw new UserError("Campaign not found.", 404);
    if (c.status === "ACTIVE") after(() => tick().catch((e) => console.error("tick failed", e)));
    return Response.json(campaignView(c));
  });
}
