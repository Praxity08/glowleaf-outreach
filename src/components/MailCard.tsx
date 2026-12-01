import type { EmailRecord } from "@/lib/types";
import { firstName, KIND_LABEL } from "@/lib/ui";

type Props = { e: EmailRecord; time: string; creatorName?: string; style?: React.CSSProperties; sentPrefix?: boolean };

const DELIVERY: Record<EmailRecord["delivery"], string> = {
  sent: "sent",
  sandbox: "sandbox",
  failed: "failed",
  received: "received",
  simulated: "simulated",
};

/** Outbound emails are white cards; creator replies are dark bubbles, so the two never look alike. */
export function MailCard({ e, time, creatorName, style, sentPrefix }: Props) {
  if (e.direction === "in") {
    return (
      <article className="mail in" style={style}>
        <div className="mail-top">
          <span className="who">
            ↩ {sentPrefix ? "Received" : "Creator reply"} · {creatorName ? firstName(creatorName) : e.from}
            {e.delivery === "simulated" ? " (simulated)" : ""}
          </span>
          <span className="mail-time">{time}</span>
        </div>
        <p className="mail-body">{e.body}</p>
        {e.read && <div className="read">Read as: {e.read}</div>}
      </article>
    );
  }
  const offVoice = Boolean(e.voice?.issues.length);
  return (
    <article className="mail" style={style}>
      <div className="mail-top">
        <span className="mail-subj">{e.subject}</span>
        <span className="mail-time">{time}</span>
      </div>
      <div className="mail-to">
        {sentPrefix ? "Sent · " : ""}Glowleaf → {e.to.join(", ")}
      </div>
      <div className="tags">
        <span className="tag">{KIND_LABEL[e.kind] ?? e.kind}</span>
        {e.voice && (
          <span className={`tag ${offVoice ? "off" : "on"}`} title={e.voice.issues.join("; ") || "Passes the voice guide check"}>
            {offVoice ? "off-voice" : "on-voice"}
            {e.voice.source === "ai" ? " · AI" : ""}
          </span>
        )}
        <span className={`tag ${e.delivery}`}>{DELIVERY[e.delivery]}</span>
      </div>
      <p className={`mail-body ${e.kind === "summary" ? "mono" : ""}`}>{e.body}</p>
      {e.error && <div className="mail-err">Send error: {e.error}</div>}
    </article>
  );
}
