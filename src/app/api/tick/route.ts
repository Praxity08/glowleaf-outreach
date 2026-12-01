import { safe } from "@/lib/api";
import { tick } from "@/lib/runner";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Heartbeat: an external cron (e.g. cron-job.org every minute) calls this to read
// replies, send reminders, mark no-responses and send summaries.
async function run() {
  return safe(async () => Response.json(await tick({ force: true })));
}

export const GET = run;
export const POST = run;
