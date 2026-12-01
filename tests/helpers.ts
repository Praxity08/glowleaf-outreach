import * as XLSX from "xlsx";

export type Row = Record<string, unknown>;

export const CREATORS: Row[] = [
  { creator_id: "C001", name: "Riya Kapoor", email: "riya@example.com", niche: "Skincare", standard_fee: 10000, max_fee: 14000 },
  { creator_id: "C002", name: "Arjun Mehta", email: "arjun@example.com", niche: "Grooming", standard_fee: 8000, max_fee: 11000 },
  { creator_id: "C003", name: "Sana Shaikh", email: "sana@example.com", niche: "Beauty", standard_fee: 12000, max_fee: 15000 },
  { creator_id: "C004", name: "Kabir Rao", email: "kabir@example.com", niche: "Lifestyle", standard_fee: 9000, max_fee: 12000 },
];

export const INVITES: Row[] = [
  { invite_id: "INV-001", creator_id: "C001", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2027-12-15", manager_email: "manager@example.com" },
  { invite_id: "INV-002", creator_id: "C002", campaign: "Glow Serum Launch", deliverables: "1 Reel", post_deadline: "2027-12-15", manager_email: "manager@example.com" },
  { invite_id: "INV-003", creator_id: "C003", campaign: "Glow Serum Launch", deliverables: "2 Stories", post_deadline: "2027-12-15", manager_email: "manager@example.com" },
  { invite_id: "INV-004", creator_id: "C004", campaign: "Glow Serum Launch", deliverables: "1 Reel", post_deadline: "2027-12-15", manager_email: "manager@example.com" },
];

export function workbook(sheets: Record<string, Row[]>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
