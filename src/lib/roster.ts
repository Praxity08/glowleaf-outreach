// Reads the uploaded Excel roster and checks it before anything is sent.
import * as XLSX from "xlsx";
import { parseFeeCell } from "./money";
import type { CellFix, Creator, InvitationInput, Issue, ParsedRoster, ScriptedReply } from "./types";

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const text = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isoDate(v);
  return String(v).replace(/\s+/g, " ").trim();
};

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;

type FieldSpec = { key: string; label: string; aliases: string[]; required: boolean };

const CREATOR_FIELDS: FieldSpec[] = [
  { key: "id", label: "creator_id", aliases: ["creatorid", "id", "creatorcode", "creator", "creatorno"], required: true },
  { key: "name", label: "name", aliases: ["name", "creatorname", "fullname"], required: false },
  { key: "email", label: "email", aliases: ["email", "emailid", "emailaddress", "creatoremail", "mail"], required: true },
  { key: "niche", label: "niche", aliases: ["niche", "category", "vertical"], required: false },
  {
    key: "standard",
    label: "standard_fee",
    aliases: ["standardfee", "standard", "fee", "standardrate", "basefee", "rate", "standardfeeinr", "standardfeers"],
    required: true,
  },
  {
    key: "max",
    label: "max_fee",
    aliases: ["maxfee", "maximumfee", "maxapprovedfee", "approvedmaxfee", "approvedmax", "maxrate", "max", "maximum", "maximumapprovedfee", "maxfeeinr", "maxfeers"],
    required: true,
  },
];

const INVITE_FIELDS: FieldSpec[] = [
  { key: "invite", label: "invite_id", aliases: ["inviteid", "invitationid", "invite", "invitation", "inviteno", "id"], required: true },
  { key: "creator", label: "creator_id", aliases: ["creatorid", "creator", "creatorname", "creatoremail"], required: true },
  { key: "campaign", label: "campaign", aliases: ["campaign", "campaignname"], required: false },
  { key: "product", label: "product", aliases: ["product", "productname"], required: false },
  {
    key: "deliverables",
    label: "deliverables",
    aliases: ["deliverables", "deliverable", "expecteddeliverables", "deliverablesexpected", "whattodeliver", "expecteddeliverable"],
    required: false,
  },
  { key: "deadline", label: "post_deadline", aliases: ["postdeadline", "postingdeadline", "deadline", "postby", "duedate", "postdate"], required: false },
  {
    key: "manager",
    label: "manager_email",
    aliases: ["manageremail", "brandmanageremail", "reportto", "reporttoemail", "manager", "reportingemail", "brandmanager"],
    required: true,
  },
];

const REPLY_FIELDS: FieldSpec[] = [
  { key: "invite", label: "invite_id", aliases: ["inviteid", "invitationid", "invite", "id"], required: true },
  { key: "reply", label: "reply", aliases: ["reply", "replytext", "creatorreply", "message", "response", "text", "body", "email"], required: true },
];

function mapHeaders(headerRow: unknown[], fields: FieldSpec[]) {
  const headers = headerRow.map(norm);
  const map: Record<string, number> = {};
  for (const f of fields) {
    // exact alias first, in alias order, then skip columns already taken
    for (const alias of f.aliases) {
      const idx = headers.findIndex((h, i) => h === alias && !Object.values(map).includes(i));
      if (idx >= 0) {
        map[f.key] = idx;
        break;
      }
    }
  }
  const missing = fields.filter((f) => f.required && map[f.key] === undefined).map((f) => f.label);
  return { map, missing };
}

function sheetRows(ws: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
}

/** Finds the header row (first row with at least two non-empty cells). */
function splitHeader(rows: unknown[][]) {
  const idx = rows.findIndex((r) => r.filter((c) => text(c) !== "").length >= 2);
  if (idx < 0) return { header: [] as unknown[], body: [] as { cells: unknown[]; row: number }[] };
  return {
    header: rows[idx],
    body: rows
      .slice(idx + 1)
      .map((cells, i) => ({ cells, row: idx + i + 2 }))
      .filter((r) => r.cells.some((c) => text(c) !== "")),
  };
}

function findSheet(wb: XLSX.WorkBook, nameTest: RegExp, fields: FieldSpec[], exclude: string[] = []) {
  const byName = wb.SheetNames.find((n) => nameTest.test(norm(n)) && !exclude.includes(n));
  if (byName) return byName;
  // fall back to a sheet whose headers fit
  return wb.SheetNames.find((n) => {
    if (exclude.includes(n)) return false;
    const { header } = splitHeader(sheetRows(wb.Sheets[n]));
    return header.length > 0 && mapHeaders(header, fields).missing.length === 0;
  });
}

const formatDeadline = (v: unknown): string => {
  if (v instanceof Date) return isoDate(v);
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  return text(v);
};

export function parseRoster(data: ArrayBuffer | Buffer, now = new Date()): ParsedRoster {
  const issues: Issue[] = [];
  type Extra = Pick<Issue, "fix" | "field" | "value" | "options">;
  const err = (message: string, sheet?: string, row?: number, extra: Extra = {}) => issues.push({ level: "error", message, sheet, row, ...extra });
  const warn = (message: string, sheet?: string, row?: number) => issues.push({ level: "warning", message, sheet, row });
  const empty: ParsedRoster = { creators: [], invitations: [], scriptedReplies: [], issues };

  const bytes = new Uint8Array(data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx / .xlsm
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0; // legacy .xls
  if (!isZip && !isOle) {
    err("This file isn't an Excel workbook.", undefined, undefined, {
      fix: "Save the roster as an Excel .xlsx file (Download template has the right layout) and upload that.",
    });
    return empty;
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: "buffer", cellDates: true });
  } catch {
    err("This file couldn't be opened as an Excel workbook. It may be damaged or password-protected.", undefined, undefined, {
      fix: "Open it in Excel or Google Sheets, save a fresh copy as .xlsx and upload that.",
    });
    return empty;
  }
  if (!wb.SheetNames.length) {
    err("The workbook has no sheets.", undefined, undefined, { fix: "Use the Glowleaf template: it has a Creators sheet and an Invitations sheet." });
    return empty;
  }

  const creatorSheet = findSheet(wb, /creator|roster|influencer/, CREATOR_FIELDS);
  const inviteSheet = findSheet(wb, /invit/, INVITE_FIELDS, creatorSheet ? [creatorSheet] : []);
  if (!creatorSheet)
    err('Missing sheet: "Creators". The workbook needs a Creators sheet listing creator_id, name, email, niche, standard_fee and max_fee.', undefined, undefined, {
      fix: "Add a sheet named Creators with those six columns (Download template shows the layout), one creator per row.",
    });
  if (!inviteSheet)
    err('Missing sheet: "Invitations". The workbook needs an Invitations sheet listing invite_id, creator_id, campaign, deliverables, post_deadline and manager_email.', undefined, undefined, {
      fix: "Add a sheet named Invitations with those six columns (Download template shows the layout), one invitation per row.",
    });
  if (!creatorSheet || !inviteSheet) return empty;

  // ---- Creators ----
  const creators: Creator[] = [];
  const cRows = splitHeader(sheetRows(wb.Sheets[creatorSheet]));
  const cMap = mapHeaders(cRows.header, CREATOR_FIELDS);
  if (cMap.missing.length) {
    err(`The "${creatorSheet}" sheet is missing column(s): ${cMap.missing.join(", ")}.`, creatorSheet, undefined, {
      fix: `Add a header cell named ${cMap.missing.join(", ")} to the top row of the sheet and fill it in for every creator.`,
    });
  } else {
    const seen = new Set<string>();
    for (const { cells, row } of cRows.body) {
      const get = (k: string) => cells[cMap.map[k]];
      const id = text(get("id"));
      const name = text(get("name")) || id;
      const label = `${id || "(no id)"}${name && name !== id ? ` – ${name}` : ""}`;
      if (!id) {
        err(`Creator on row ${row} has no creator_id.`, creatorSheet, row, { field: "creator_id", fix: "Give this creator a short ID such as C001 (it must match the creator_id on their invitation)." });
        continue;
      }
      if (seen.has(norm(id)))
        err(`Creator ID ${id} appears more than once.`, creatorSheet, row, { field: "creator_id", value: id, fix: "Give each creator their own creator_id, then check each invitation points at the right one." });
      seen.add(norm(id));
      const email = text(get("email"));
      if (!email) err(`Creator ${label} has no email address.`, creatorSheet, row, { field: "email", fix: "Add the creator's email address. It's where their offer is sent." });
      else if (!EMAIL_RE.test(email))
        err(`Creator ${label} has an invalid email address: "${email}".`, creatorSheet, row, { field: "email", value: email, fix: "Correct the address so it looks like name@example.com." });
      const standard = parseFeeCell(get("standard"));
      const max = parseFeeCell(get("max"));
      if (standard === null)
        err(`Creator ${label} has no valid standard_fee.`, creatorSheet, row, { field: "standard_fee", value: text(get("standard")), fix: "Enter the fee we open with, in rupees, as a number such as 10000." });
      if (max === null)
        err(`Creator ${label} has no valid max_fee.`, creatorSheet, row, { field: "max_fee", value: text(get("max")), fix: "Enter the most we can pay this creator, in rupees, as a number such as 14000." });
      if (standard !== null && max !== null && max < standard)
        err(`Creator ${label} has a max_fee (${max}) lower than their standard_fee (${standard}).`, creatorSheet, row, {
          field: "max_fee",
          value: String(max),
          fix: `Make max_fee at least ${standard}, the standard fee, or lower the standard fee.`,
        });
      creators.push({ id, name, email, niche: text(get("niche")), standardFee: standard ?? 0, maxFee: max ?? 0 });
    }
    if (!creators.length) err(`The "${creatorSheet}" sheet has no creators.`, creatorSheet, undefined, { fix: "Add at least one creator below the header row." });
  }

  // ---- Invitations ----
  const invitations: InvitationInput[] = [];
  const iRows = splitHeader(sheetRows(wb.Sheets[inviteSheet]));
  const iMap = mapHeaders(iRows.header, INVITE_FIELDS);
  if (iMap.missing.length) {
    err(`The "${inviteSheet}" sheet is missing column(s): ${iMap.missing.join(", ")}.`, inviteSheet, undefined, {
      fix: `Add a header cell named ${iMap.missing.join(", ")} to the top row of the sheet and fill it in for every invitation.`,
    });
  } else {
    const seen = new Set<string>();
    const today = isoDate(now);
    for (const { cells, row } of iRows.body) {
      const get = (k: string) => (iMap.map[k] === undefined ? null : cells[iMap.map[k]]);
      const inviteId = text(get("invite"));
      if (!inviteId) {
        err(`Invitation on row ${row} has no invite_id.`, inviteSheet, row, { field: "invite_id", fix: "Give the invitation an ID such as INV-001. It goes in every email subject so replies can be matched." });
        continue;
      }
      if (seen.has(norm(inviteId)))
        err(`Invite ID ${inviteId} appears more than once.`, inviteSheet, row, { field: "invite_id", value: inviteId, fix: "Give each invitation its own invite_id, otherwise replies can't be matched to the right one." });
      seen.add(norm(inviteId));

      const creatorRef = text(get("creator"));
      const creator =
        creators.find((c) => norm(c.id) === norm(creatorRef)) ??
        creators.find((c) => c.name && norm(c.name) === norm(creatorRef)) ??
        creators.find((c) => c.email && c.email.toLowerCase() === creatorRef.toLowerCase());
      const creatorIds = creators.map((c) => c.id);
      if (!creatorRef)
        err(`Invitation ${inviteId} doesn't say which creator it is for.`, inviteSheet, row, {
          field: "creator_id",
          options: creatorIds,
          fix: "Fill in creator_id with one of the IDs on the Creators sheet.",
        });
      else if (!creator && !cMap.missing.length)
        err(`Invitation ${inviteId} is for creator "${creatorRef}", who isn't on the Creators sheet.`, inviteSheet, row, {
          field: "creator_id",
          value: creatorRef,
          options: creatorIds,
          fix: `Change creator_id to one of the creators on the Creators sheet, or add ${creatorRef} to that sheet.`,
        });

      const managerEmail = text(get("manager"));
      if (!managerEmail)
        err(`Invitation ${inviteId} has no manager email.`, inviteSheet, row, {
          field: "manager_email",
          fix: "Add the brand manager's email. Escalations and the final summary go there, so the campaign can't run without it.",
        });
      else if (!EMAIL_RE.test(managerEmail))
        err(`Invitation ${inviteId} has an invalid manager email: "${managerEmail}".`, inviteSheet, row, {
          field: "manager_email",
          value: managerEmail,
          fix: "Correct it so it looks like name@brand.com.",
        });

      const campaign = text(get("campaign"));
      const deliverables = text(get("deliverables"));
      const deadline = formatDeadline(get("deadline"));
      if (!campaign) warn(`Invitation ${inviteId} has no campaign name.`, inviteSheet, row);
      if (!deliverables) warn(`Invitation ${inviteId} has no deliverables listed.`, inviteSheet, row);
      if (!deadline) warn(`Invitation ${inviteId} has no posting deadline.`, inviteSheet, row);
      else if (/^\d{4}-\d{2}-\d{2}$/.test(deadline) && deadline < today)
        warn(`Invitation ${inviteId} has a posting deadline in the past (${deadline}).`, inviteSheet, row);

      invitations.push({
        inviteId,
        creatorId: creator?.id ?? creatorRef,
        campaign,
        product: text(get("product")),
        deliverables,
        deadline,
        managerEmail,
      });
    }
    if (!invitations.length) err(`The "${inviteSheet}" sheet has no invitations.`, inviteSheet, undefined, { fix: "Add at least one invitation below the header row." });
  }

  // ---- Optional scripted replies (for simulated test runs) ----
  const scriptedReplies: ScriptedReply[] = [];
  const replySheet = wb.SheetNames.find((n) => /repl|response/.test(norm(n)) && n !== creatorSheet && n !== inviteSheet);
  if (replySheet) {
    const rRows = splitHeader(sheetRows(wb.Sheets[replySheet]));
    const rMap = mapHeaders(rRows.header, REPLY_FIELDS);
    if (rMap.missing.length) {
      warn(`The "${replySheet}" sheet was ignored: it needs invite_id and reply columns.`, replySheet);
    } else {
      for (const { cells, row } of rRows.body) {
        const inviteId = text(cells[rMap.map.invite]);
        const replyText = String(cells[rMap.map.reply] ?? "").trim();
        if (!inviteId || !replyText) continue;
        const inv = invitations.find((i) => norm(i.inviteId) === norm(inviteId));
        if (!inv) {
          warn(`Reply on row ${row} is for ${inviteId}, which isn't an invitation in this file. It was ignored.`, replySheet, row);
          continue;
        }
        scriptedReplies.push({ inviteId: inv.inviteId, text: replyText, row });
      }
    }
  }

  return { creators, invitations, scriptedReplies, issues };
}

const FIXABLE: Record<string, string> = {
  creator_id: "id",
  email: "email",
  standard_fee: "standard",
  max_fee: "max",
  invite_id: "invite",
  manager_email: "manager",
};

/**
 * Writes corrections typed into the app into the uploaded workbook, so the fixed roster goes
 * through exactly the same checks as a fresh upload. Unknown sheets or columns are ignored.
 */
export function applyFixes(data: ArrayBuffer | Buffer, fixes: CellFix[]): Buffer {
  const wb = XLSX.read(data, { type: "buffer", cellDates: true });
  for (const f of fixes) {
    const ws = wb.Sheets[f.sheet];
    const key = FIXABLE[f.field];
    if (!ws || !key || !Number.isInteger(f.row) || f.row < 2) continue;
    const rows = sheetRows(ws);
    const headerIdx = rows.findIndex((r) => r.filter((c) => text(c) !== "").length >= 2);
    if (headerIdx < 0) continue;
    // A sheet is "Creators-like" if its headers fit the creator fields; otherwise invitations.
    const asCreators = mapHeaders(rows[headerIdx], CREATOR_FIELDS);
    const fields = asCreators.missing.length === 0 && (f.field !== "manager_email" && f.field !== "invite_id") ? CREATOR_FIELDS : INVITE_FIELDS;
    const { map } = mapHeaders(rows[headerIdx], fields);
    const col = map[fields === CREATOR_FIELDS ? key : key === "id" ? "creator" : key];
    if (col === undefined) continue;
    const value = String(f.value ?? "").trim().slice(0, 300);
    const isFee = f.field === "standard_fee" || f.field === "max_fee";
    const cell = isFee && parseFeeCell(value) !== null ? parseFeeCell(value)! : value;
    XLSX.utils.sheet_add_aoa(ws, [[cell]], { origin: { r: f.row - 1, c: col } });
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
