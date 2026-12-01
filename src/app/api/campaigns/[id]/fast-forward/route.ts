import { campaignView, safe } from "@/lib/api";
import { fastForward } from "@/lib/runner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return safe(async () => {
    const { id } = await params;
    return Response.json(campaignView(await fastForward(id)));
  });
}
