import { safe } from "@/lib/api";
import * as E from "@/lib/emails";
import { buildInvitations } from "@/lib/engine";
import type { EmailKind } from "@/lib/types";
import { sanitizeVoice } from "@/lib/voice";
import { writeInVoice } from "@/lib/writer";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Renders every creator email for a sample creator, so the guide can be checked before saving. */
export async function POST(req: Request) {
  return safe(async () => {
    const body = await req.json().catch(() => ({}));
    const v = sanitizeVoice(body?.voice);
    const useAi = body?.ai === true;
    const [inv] = buildInvitations(
      [{ id: "C001", name: "Riya Kapoor", email: "riya.kapoor@example.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 }],
      [{ inviteId: "INV-001", creatorId: "C001", campaign: "Glow Serum Launch", product: "", deliverables: "1 Reel and 2 Stories", deadline: "2027-01-15", managerEmail: "manager@example.com" }],
      Date.now(),
    );
    const counterInv = { ...inv, currentOffer: inv.maxFee };
    const samples: { kind: EmailKind; label: string; draft: E.Draft; reply?: string }[] = [
      { kind: "offer", label: "First offer", draft: E.offerEmail(inv, v) },
      { kind: "reminder", label: "Reminder (no reply)", draft: E.reminderEmail(inv, v) },
      { kind: "counter", label: "Counter at the maximum", draft: E.counterEmail(counterInv, 18000, v), reply: "My rate is 18k, I have 250k followers." },
      { kind: "clarify", label: "Clarification", draft: E.clarifyEmail(inv, v), reply: "Hmm, maybe. Let me see." },
      { kind: "confirm", label: "Confirmation", draft: E.confirmEmail(inv, 12000, v), reply: "Yes, 12k works!" },
      { kind: "decline", label: "Polite no (above maximum)", draft: E.finalNoEmail(counterInv, v), reply: "I still need 16k." },
      { kind: "close", label: "Closing after a no", draft: E.closeEmail(inv, "declined", v), reply: "Not interested, thanks." },
      { kind: "escalation_hold", label: "Escalation holding note", draft: E.escalationHoldEmail(inv, ["Exclusivity"], v), reply: "Yes, but I'd want exclusivity." },
    ];
    const out = await Promise.all(
      samples.map(async (s) => {
        const w = await writeInVoice(s.kind, s.kind === "counter" || s.kind === "decline" ? counterInv : inv, s.draft, v, { allowAi: useAi, creatorReply: s.reply });
        return { kind: s.kind, label: s.label, subject: w.draft.subject, body: w.draft.body, voice: w.voice };
      }),
    );
    return Response.json({ samples: out, voice: v });
  });
}
