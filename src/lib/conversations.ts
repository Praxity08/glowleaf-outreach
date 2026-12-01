// Groups every email across campaigns by creator, for the Conversations page.
import type { Campaign, EmailRecord, InvitationStatus } from "./types";

export type ConversationGroup = {
  campaignId: string;
  title: string;
  createdAt: number;
  inviteId: string;
  status: InvitationStatus;
  agreedFee: number | null;
  /** A simulated test run (roster with a Replies sheet): no real emails were sent. */
  test: boolean;
  emails: EmailRecord[];
};

export type Conversation = {
  key: string;
  name: string;
  email: string;
  status: InvitationStatus;
  sent: number;
  received: number;
  lastAt: number | null;
  last: { direction: "in" | "out"; body: string } | null;
  /** Every thread with this person came from a simulated test run. */
  test: boolean;
  groups: ConversationGroup[];
};

const key = (email: string) => email.trim().toLowerCase().replace(/\+[^@]*@/, "@");

/** `campaigns` should be newest first; groups keep that order and emails stay in time order. */
export function buildConversations(campaigns: Campaign[]): Conversation[] {
  const people = new Map<string, Conversation>();
  for (const c of campaigns) {
    if (c.status === "REJECTED") continue;
    for (const inv of c.invitations) {
      const k = key(inv.creatorEmail);
      let p = people.get(k);
      if (!p) {
        p = { key: k, name: inv.creatorName, email: inv.creatorEmail, status: inv.status, sent: 0, received: 0, lastAt: null, last: null, test: true, groups: [] };
        people.set(k, p);
      }
      const emails = c.emails.filter((e) => e.inviteId === inv.inviteId).sort((a, b) => a.realAt - b.realAt);
      p.groups.push({ campaignId: c.id, title: c.title, createdAt: c.createdAt, inviteId: inv.inviteId, status: inv.status, agreedFee: inv.agreedFee, test: c.scripted, emails });
      if (!c.scripted) p.test = false;
      for (const e of emails) {
        if (e.direction === "in") p.received++;
        else if (e.kind !== "escalation") p.sent++;
        if (p.lastAt === null || e.realAt > p.lastAt) {
          p.lastAt = e.realAt;
          p.last = { direction: e.direction, body: e.body };
        }
      }
    }
  }
  return [...people.values()].sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
}
