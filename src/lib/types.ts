// Shared data shapes for the creator outreach agent.
import type { VoiceGuide } from "./voice";

export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export type InvitationStatus = "AWAITING_REPLY" | FinalStatus;

/** What the agent is currently waiting for a reply to. */
export type Stage = "OFFER" | "COUNTER" | "CLARIFY";

export type Creator = {
  id: string;
  name: string;
  email: string;
  niche: string;
  standardFee: number;
  maxFee: number;
};

export type InvitationInput = {
  inviteId: string;
  creatorId: string;
  campaign: string;
  product: string;
  deliverables: string;
  deadline: string;
  managerEmail: string;
};

export type ScriptedReply = { inviteId: string; text: string; row: number };

export type Issue = {
  level: "error" | "warning";
  sheet?: string;
  row?: number;
  message: string;
  /** What to do about it, in plain words. */
  fix?: string;
  /** Overrides the "Sheet, row N" location (e.g. "Creator 2" for typed-in rosters). */
  where?: string;
  /** Column that can be corrected in the app (creator_id, email, standard_fee, max_fee, invite_id, manager_email). */
  field?: string;
  /** Current value of that cell, if any. */
  value?: string;
  /** Allowed values for the cell (e.g. creator IDs on the Creators sheet). */
  options?: string[];
};

/** A correction typed into the app for one cell of the uploaded roster. */
export type CellFix = { sheet: string; row: number; field: string; value: string };

export type ParsedRoster = {
  creators: Creator[];
  invitations: InvitationInput[];
  scriptedReplies: ScriptedReply[];
  issues: Issue[];
};

export type EmailKind =
  | "offer"
  | "reminder"
  | "counter"
  | "clarify"
  | "confirm"
  | "decline"
  | "close"
  | "escalation_hold"
  | "escalation"
  | "summary"
  | "file_error"
  | "creator_reply";

export type EmailRecord = {
  id: string;
  direction: "out" | "in";
  kind: EmailKind;
  inviteId: string | null;
  from: string;
  to: string[];
  subject: string;
  body: string;
  at: number; // campaign clock (ms)
  realAt: number; // wall clock (ms)
  /** sent = delivered to SMTP, sandbox = shown in app only, failed = SMTP error, simulated = reply typed in the app */
  delivery: "sent" | "sandbox" | "failed" | "received" | "simulated";
  messageId?: string;
  inReplyTo?: string;
  error?: string;
  /** Voice-guide check for creator emails: who wrote the prose and any problems found. */
  voice?: { source: "ai" | "template"; issues: string[]; note?: string };
  /** For creator replies: how the reply reader understood it, e.g. "propose_fee (25000)". */
  read?: string;
};

export type Classification = {
  intent: "accept" | "propose_fee" | "decline" | "unsubscribe" | "unclear";
  fee: number | null;
  /** Requests for terms the brief doesn't cover (exclusivity, ad usage rights, ...). */
  extraRequests: string[];
  summary: string;
  source: "ai" | "rules";
  note?: string;
};

export type LogEntry = { at: number; realAt: number; inviteId: string | null; text: string };

export type Invitation = InvitationInput & {
  creatorName: string;
  creatorEmail: string;
  niche: string;
  standardFee: number;
  maxFee: number;

  status: InvitationStatus;
  stage: Stage;
  currentOffer: number;
  agreedFee: number | null;
  counterSent: boolean;
  clarificationAsked: boolean;
  reminderSent: boolean;
  reminderAt: number | null;
  optedOut: boolean;
  awaitingSince: number;
  closedAt: number | null;
  outcome: string; // plain-English reason for the current status
  escalationReason: string | null;
  threadMessageIds: string[];
};

export type CampaignStatus = "ACTIVE" | "COMPLETE" | "REJECTED";

export type Timing = {
  reminderAfterMs: number;
  noResponseAfterMs: number;
  hardStopMs: number;
};

export type Campaign = {
  id: string;
  createdAt: number; // wall clock
  fileName: string;
  title: string;
  status: CampaignStatus;
  speed: "standard" | "fast";
  scripted: boolean; // file carried a Replies sheet; run is fully simulated
  emailMode: "gmail" | "sandbox";
  clockOffsetMs: number;
  timing: Timing;
  managerEmails: string[];
  invitations: Invitation[];
  emails: EmailRecord[];
  issues: Issue[];
  log: LogEntry[];
  summarySentAt: number | null;
  summaryText: string | null;
  completedAt: number | null;
  /** Voice guide snapshot taken at upload, so one campaign always sounds the same. */
  voice?: VoiceGuide;
  version: number;
};
