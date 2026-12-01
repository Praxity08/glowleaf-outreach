// Sending (Gmail SMTP or in-app sandbox) and reading replies (Gmail IMAP).
import nodemailer, { type Transporter } from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { gmailConfig, SENDER_NAME, senderAddress } from "./config";

export type SendResult = { delivery: "sent" | "sandbox" | "failed"; messageId: string; error?: string };

let transporter: Transporter | null = null;
function getTransport() {
  const cfg = gmailConfig();
  if (!cfg) return null;
  transporter ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

const localMessageId = () => `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@glowleaf.local>`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The same words as the plain-text body, as simple HTML. Real person-to-person mail is
 * nearly always text + HTML, and bare text-only mail from a new sender scores worse with
 * spam filters. No images, links, tracking or styling beyond a readable font.
 */
export function bodyToHtml(body: string): string {
  const blocks = body.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const html = blocks
    .map((block) => {
      const lines = block.split("\n");
      if (lines.every((l) => /^\s*•\s/.test(l))) return `<ul style="margin:0 0 14px;padding-left:20px">${lines.map((l) => `<li>${esc(l.replace(/^\s*•\s*/, ""))}</li>`).join("")}</ul>`;
      if (lines.some((l) => /^\s{2,}\S/.test(l) || /\S {3,}\S/.test(l))) return `<pre style="margin:0 0 14px;font:14px/1.5 Menlo,Consolas,monospace">${esc(block)}</pre>`;
      return `<p style="margin:0 0 14px">${lines.map(esc).join("<br>")}</p>`;
    })
    .join("");
  return `<div style="font:15px/1.55 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#17211b">${html}</div>`;
}

export async function sendEmail(opts: {
  to: string[];
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string[];
  sandbox?: boolean;
  fromName?: string;
}): Promise<SendResult> {
  const t = opts.sandbox ? null : getTransport();
  if (!t) return { delivery: "sandbox", messageId: localMessageId() };
  try {
    const info = await t.sendMail({
      from: { name: opts.fromName || SENDER_NAME, address: senderAddress() },
      to: opts.to,
      subject: opts.subject,
      text: opts.body,
      html: bodyToHtml(opts.body),
      inReplyTo: opts.inReplyTo,
      references: opts.references?.length ? opts.references : undefined,
    });
    return { delivery: "sent", messageId: info.messageId };
  } catch (e) {
    return { delivery: "failed", messageId: localMessageId(), error: e instanceof Error ? e.message : String(e) };
  }
}

export type InboundEmail = {
  uid: number;
  messageId: string;
  from: string;
  subject: string;
  text: string;
  inReplyTo: string[];
  date: number;
  automated: boolean;
};

/** Reads unread messages from the Gmail inbox since a date. Marks them read once handled via the callback. */
export async function readInbox(since: Date, handle: (m: InboundEmail) => Promise<boolean>): Promise<{ read: number; error?: string }> {
  const cfg = gmailConfig();
  if (!cfg) return { read: 0 };
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
    socketTimeout: 20_000,
  });
  let read = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ seen: false, since }, { uid: true })) || [];
      for (const uid of uids.slice(0, 40)) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const parsed = await simpleParser(msg.source);
        const from = parsed.from?.value?.[0]?.address?.toLowerCase() ?? "";
        const refs = [parsed.inReplyTo, ...(Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [])]
          .filter((x): x is string => Boolean(x))
          .flatMap((x) => x.split(/\s+/));
        const autoHeader = String(parsed.headers.get("auto-submitted") ?? "no").toLowerCase();
        const automated =
          autoHeader !== "no" ||
          /mailer-daemon|postmaster|no-?reply/i.test(from) ||
          Boolean(parsed.headers.get("x-autoreply") || parsed.headers.get("x-autorespond"));
        const handled = await handle({
          uid,
          messageId: parsed.messageId ?? `uid-${uid}-${from}`,
          from,
          subject: parsed.subject ?? "",
          text: parsed.text ?? "",
          inReplyTo: refs,
          date: parsed.date?.getTime() ?? Date.now(),
          automated,
        });
        if (handled) await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
        read++;
      }
    } finally {
      lock.release();
    }
    await client.logout();
    return { read };
  } catch (e) {
    try {
      await client.logout();
    } catch {}
    return { read, error: e instanceof Error ? e.message : String(e) };
  }
}
