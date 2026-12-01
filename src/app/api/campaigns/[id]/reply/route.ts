import { campaignView, safe } from "@/lib/api";
import { simulateReply, UserError } from "@/lib/runner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return safe(async () => {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const inviteId = typeof body?.inviteId === "string" ? body.inviteId : "";
    const text = typeof body?.text === "string" ? body.text : "";
    if (!inviteId) throw new UserError("Say which invitation the reply is for.");
    if (text.length > 5000) throw new UserError("That reply is too long (5,000 characters max).");
    const { campaign, classification } = await simulateReply(id, inviteId, text);
    return Response.json({ ...campaignView(campaign), classification });
  });
}
