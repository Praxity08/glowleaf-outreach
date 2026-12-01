import { safe } from "@/lib/api";
import { buildConversations } from "@/lib/conversations";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return safe(async () => Response.json({ conversations: buildConversations(await getStore().recentCampaigns(30)) }));
}
