import { safe } from "@/lib/api";
import { tick } from "@/lib/runner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Heartbeat: GitHub Actions (.github/workflows/tick.yml, every 5 min) and a daily Vercel cron call this to read
// replies, send reminders, mark no-responses and send summaries.
async function run() {
  return safe(async () => Response.json(await tick({ force: true })));
}

export const GET = run;
export const POST = run;
