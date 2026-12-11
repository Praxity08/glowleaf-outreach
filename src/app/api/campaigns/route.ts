import { after } from "next/server";
import { safe, systemStatus, uploadResponse } from "@/lib/api";
import { applyFixes } from "@/lib/roster";
import { createFromUpload, tick, UserError } from "@/lib/runner";
import { getStore } from "@/lib/store";
import type { CellFix } from "@/lib/types";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET() {
  return safe(async () => {
    after(() => tick().catch((e) => console.error("tick failed", e)));
    return Response.json({ campaigns: await getStore().listCampaigns(60), system: systemStatus() });
  });
}

const MAX_BYTES = 5 * 1024 * 1024;

/** Optional JSON form field: a list of strings, or of cell corrections. Anything malformed is a clear 400. */
function jsonField<T>(form: FormData, name: string, check: (v: unknown) => v is T): T | undefined {
  const raw = form.get(name);
  if (raw === null || raw === "") return undefined;
  let v: unknown;
  try {
    v = JSON.parse(String(raw));
  } catch {
    throw new UserError(`The "${name}" field must be JSON.`);
  }
  if (!check(v)) throw new UserError(`The "${name}" field isn't in the expected format.`);
  return v;
}
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 500 && v.every((x) => typeof x === "string");
const isFixes = (v: unknown): v is CellFix[] =>
  Array.isArray(v) &&
  v.length <= 500 &&
  v.every((f) => f && typeof f === "object" && typeof f.sheet === "string" && Number.isInteger(f.row) && typeof f.field === "string" && typeof f.value === "string");

/**
 * Upload a roster. Optional fields:
 * - optOutCheck=ask: if anyone on the roster asked not to be emailed, start nothing and return them (409).
 * - contactAnyway: JSON list of those addresses the manager chose to email anyway.
 * - fixes: JSON list of {sheet,row,field,value} corrections typed into the app after a rejection.
 */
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
    const contactAnyway = jsonField(form, "contactAnyway", isStrings);
    const fixes = jsonField(form, "fixes", isFixes);
    let buf: Buffer = Buffer.from(await file.arrayBuffer());
    let name = file.name || "roster.xlsx";
    if (fixes?.length) {
      try {
        buf = applyFixes(buf, fixes);
      } catch {
        throw new UserError("Couldn't apply the corrections to this file. Please fix the file in Excel and upload it again.");
      }
      if (!/\(fixed in app\)$/.test(name)) name = `${name} (fixed in app)`;
    }
    const res = await createFromUpload(name, buf, speed, { mode: form.get("optOutCheck") === "ask" ? "ask" : "skip", contactAnyway });
    return uploadResponse(res);
  });
}
