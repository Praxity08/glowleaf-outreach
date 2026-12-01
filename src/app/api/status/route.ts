import { safe, systemStatus } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  return safe(async () => Response.json({ ok: true, ...systemStatus() }));
}
