import { safe } from "@/lib/api";
import { geminiConfig } from "@/lib/config";
import { loadVoice, saveVoice, UserError } from "@/lib/runner";
import { DEFAULT_VOICE } from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function GET() {
  return safe(async () => Response.json({ voice: await loadVoice(), defaults: DEFAULT_VOICE, aiConfigured: Boolean(geminiConfig()) }));
}

export async function PUT(req: Request) {
  return safe(async () => {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new UserError("Send the voice guide as JSON.");
    const voice = await saveVoice(body.reset ? null : body.voice);
    return Response.json({ voice, saved: true });
  });
}
