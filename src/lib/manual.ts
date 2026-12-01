// Manual entry: the manager types the campaign and creators into a form instead of uploading
// Excel. We turn that into the standard two-sheet roster and send it through the exact same
// checker and pipeline as an upload, so both routes follow one set of rules.
import * as XLSX from "xlsx";

export type ManualCreator = { name?: unknown; email?: unknown; niche?: unknown; standardFee?: unknown; maxFee?: unknown };
export type ManualInput = {
  campaign?: unknown;
  product?: unknown;
  deliverables?: unknown;
  deadline?: unknown;
  managerEmail?: unknown;
  creators?: unknown;
};

export const MAX_MANUAL_CREATORS = 200;

const text = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
// Fees stay as typed ("12000", "12,000", "₹12k") so the roster checker reads and reports them the same way as Excel cells.
const fee = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : text(v, 40));

export const creatorId = (i: number) => `C${String(i + 1).padStart(3, "0")}`;
export const inviteId = (i: number) => `INV-${String(i + 1).padStart(3, "0")}`;

export class ManualInputError extends Error {}

/** Builds the roster workbook (Creators + Invitations sheets) from the form. Blank creator rows are skipped. */
export function rosterFromForm(input: ManualInput): Buffer {
  if (!input || typeof input !== "object") throw new ManualInputError("Send the campaign details as JSON.");
  const raw = Array.isArray(input.creators) ? (input.creators as ManualCreator[]) : [];
  const creators = raw.filter((c) => c && typeof c === "object" && [c.name, c.email, c.niche, c.standardFee, c.maxFee].some((v) => text(v) !== ""));
  if (creators.length === 0) throw new ManualInputError("Add at least one creator.");
  if (creators.length > MAX_MANUAL_CREATORS) throw new ManualInputError(`That's more than ${MAX_MANUAL_CREATORS} creators. Please upload a file instead.`);

  const shared = {
    campaign: text(input.campaign, 120),
    product: text(input.product, 120),
    deliverables: text(input.deliverables, 300),
    deadline: text(input.deadline, 40),
    manager: text(input.managerEmail, 200),
  };

  const creatorRows: (string | number)[][] = [["creator_id", "name", "email", "niche", "standard_fee", "max_fee"]];
  const inviteRows: string[][] = [["invite_id", "creator_id", "campaign", "product", "deliverables", "post_deadline", "manager_email"]];
  creators.forEach((c, i) => {
    creatorRows.push([creatorId(i), text(c.name, 120), text(c.email, 200), text(c.niche, 80), fee(c.standardFee), fee(c.maxFee)]);
    inviteRows.push([inviteId(i), creatorId(i), shared.campaign, shared.product, shared.deliverables, shared.deadline, shared.manager]);
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(creatorRows), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inviteRows), "Invitations");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
