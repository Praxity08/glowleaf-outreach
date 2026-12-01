import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

const CREATOR_HEADERS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_HEADERS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

function book(sheets: Record<string, unknown[][]>) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = rows[0].map(() => ({ wch: 24 }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind");
  let buf: Buffer;
  let name: string;
  if (kind === "sample") {
    name = "Glowleaf_Sample_Test_With_Replies.xlsx";
    buf = book({
      Creators: [
        CREATOR_HEADERS,
        ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
        ["C002", "Arjun Mehta", "arjun.mehta@example.com", "Grooming", 8000, 11000],
        ["C003", "Sana Shaikh", "sana.shaikh@example.com", "Beauty", 12000, 15000],
        ["C004", "Kabir Rao", "kabir.rao@example.com", "Lifestyle", 9000, 12000],
        ["C005", "Meher Gill", "meher.gill@example.com", "Wellness", 7000, 9000],
        ["C006", "Dev Iyer", "dev.iyer@example.com", "Skincare", 11000, 13000],
      ],
      Invitations: [
        INVITE_HEADERS,
        ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2027-01-15", "manager@example.com"],
        ["INV-002", "C002", "Glow Serum Launch", "1 Reel", "2027-01-15", "manager@example.com"],
        ["INV-003", "C003", "Glow Serum Launch", "2 Stories", "2027-01-15", "manager@example.com"],
        ["INV-004", "C004", "Glow Serum Launch", "1 Reel", "2027-01-15", "manager@example.com"],
        ["INV-005", "C005", "Glow Serum Launch", "1 Reel and 1 Story", "2027-01-15", "manager@example.com"],
        ["INV-006", "C006", "Glow Serum Launch", "1 Reel", "2027-01-15", "manager@example.com"],
      ],
      Replies: [
        ["invite_id", "reply"],
        ["INV-001", "Hi! I'd love to, but my rate for a reel plus stories is 18k. I have 250k followers and another brand offered me 20k last month."],
        ["INV-001", "Okay, 14,000 works for me. Let's do it!"],
        ["INV-002", "Thanks for thinking of me, but I'm not interested right now."],
        ["INV-004", "Yes, happy to do it! One thing: I'd want exclusivity for the skincare category."],
        ["INV-005", "Hmm, maybe. Let me see how my month looks."],
        ["INV-005", "Still not sure honestly."],
        ["INV-006", "Sure, 12000 and we have a deal."],
      ],
    });
  } else if (kind === "broken") {
    // A deliberately broken roster, so anyone can see the rejection path without editing a file.
    name = "Glowleaf_Broken_Roster.xlsx";
    buf = book({
      Creators: [
        CREATOR_HEADERS,
        ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
        ["C002", "Arjun Mehta", "", "Grooming", 8000, 11000],
      ],
      Invitations: [
        INVITE_HEADERS,
        ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2027-01-15", "manager@example.com"],
        ["INV-002", "C099", "Glow Serum Launch", "1 Reel", "2027-01-15", "manager@example.com"],
        ["INV-003", "C002", "Glow Serum Launch", "2 Stories", "2027-01-15", ""],
      ],
    });
  } else {
    name = "Glowleaf_Input_Template.xlsx";
    buf = book({
      Creators: [CREATOR_HEADERS, ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]],
      Invitations: [INVITE_HEADERS, ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]],
    });
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}"`,
    },
  });
}
