import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { contrast, IDENTITY, PALETTE, STATUS_COLOURS, TYPE } from "@/lib/brand";
import { delay } from "@/lib/ui";

export const metadata = { title: "Glowleaf · Brand identity" };

export default function BrandPage() {
  return (
    <main className="page">
      <section className="brand-hero">
        <div className="lockup">
          <LogoMark size={64} />
          <span>glowleaf</span>
        </div>
        <h1>
          Glow, <span>unfiltered.</span>
        </h1>
        <p>{IDENTITY.oneLiner}</p>
        <p className="note">
          Assumed identity: the brief only says Glowleaf is a direct-to-consumer skincare brand from Mumbai that grows through micro-creators, so we read it as a fun, youth-first
          brand.
        </p>
      </section>

      <div className="cols c360">
        <section className="glass" style={{ padding: 28, gap: 10 }}>
          <h2 className="h2">Who we&apos;re for</h2>
          <p style={{ fontSize: 16, lineHeight: 1.6 }}>{IDENTITY.audience}</p>
          <p className="muted" style={{ fontSize: 15, lineHeight: 1.55 }}>
            {IDENTITY.why}
          </p>
        </section>
        <section className="glass logo-row" style={{ padding: 28 }}>
          <div className="logo-tile">
            <LogoMark size={80} label="Glowleaf logo" />
          </div>
          <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 className="h2">The logo</h2>
            <p style={{ fontSize: 15, lineHeight: 1.55 }}>
              A leaf on the glow, with one peach sparkle. Always beside the lowercase <strong>glowleaf</strong> wordmark. Keep clear space of one leaf around it; never recolour,
              stretch or add effects.
            </p>
          </div>
        </section>
      </div>

      <section className="stack" style={{ gap: 14 }}>
        <h2 className="h2 lg">Personality</h2>
        <div className="persona-grid">
          {IDENTITY.personality.map((p, i) => (
            <div key={p.trait} className="persona" style={{ background: p.bg, transform: `rotate(${p.rot})`, ...delay(i) }}>
              <div className="big">
                {p.trait}
                <br />
                <span>not {p.not}</span>
              </div>
              <div>
                <strong>This:</strong> {p.yes}
              </div>
              <div className="not">
                <strong>Not that:</strong> <s>{p.no}</s>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="glass" style={{ padding: "clamp(20px,3vw,28px)" }}>
        <h2 className="h2 lg">Palette</h2>
        <p className="muted">Every text pairing meets WCAG AA (4.5:1 or better). Peach Fizz is decoration only.</p>
        <div className="swatch-grid">
          {PALETTE.map((s, i) => {
            const on = s.textOn === "ink" ? "#17211B" : s.name === "Leaf" ? "#FFFFFF" : "#FFF8EE";
            const text = s.name !== "Peach Fizz";
            return (
              <div key={s.hex} className="swatch" style={delay(i)}>
                <div className="chipc" style={{ background: s.hex, color: on }}>
                  Aa
                </div>
                <div className="meta">
                  <b>{s.name}</b>
                  <span className="mono">{s.hex}</span>
                  <span className="muted">{s.role}</span>
                  <span className="c">
                    {text ? `${on === "#17211B" ? "Ink" : on === "#FFFFFF" ? "White" : "Cream"} ${contrast(s.hex, on)}` : "Not for text"}
                    {s.name === "Moss" ? ` · on Cream ${contrast(s.hex, "#FFF8EE")}` : ""}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <h3 className="h2" style={{ fontSize: 22, marginTop: 8 }}>
          Status colours
        </h3>
        <div className="status-row">
          {STATUS_COLOURS.map((s, i) => (
            <div key={s.key} style={{ background: s.bg, color: s.fg, ...delay(i) }}>
              <span className="k">{s.key}</span>
              <b>{s.label}</b>
              <span className="h">
                {s.bg} / {s.fg} · {contrast(s.bg, s.fg)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="cols c380">
        <section className="glass" style={{ padding: 28, gap: 14 }}>
          <h2 className="h2 lg">Type</h2>
          <div>
            <div className="spec-label">{TYPE.display.family} · headlines, numbers</div>
            <div style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "clamp(36px,5vw,52px)", letterSpacing: "-.04em", lineHeight: 1 }}>Glow, unfiltered. 14,000</div>
          </div>
          <div>
            <div className="spec-label">{TYPE.body.family} · everything else</div>
            <div style={{ fontSize: 17, lineHeight: 1.5 }}>Niacinamide, not nonsense. We tell you what&apos;s in it and what it does.</div>
          </div>
          <div>
            <div className="spec-label">DM Mono · IDs, subjects, summary</div>
            <div className="mono" style={{ fontSize: 15 }}>
              [INV-001] · ESCALATION [INV-004]
            </div>
          </div>
        </section>
        <section className="sound">
          <h2 className="h2 lg">How we sound</h2>
          {IDENTITY.sound.map((s) => (
            <div key={s.yes}>
              <b>“{s.yes}”</b>
              <s>{s.no}</s>
            </div>
          ))}
          <p style={{ fontSize: 14 }}>
            Every creator email is checked against the <Link href="/voice">voice guide</Link> before it&apos;s sent.
          </p>
        </section>
      </div>
    </main>
  );
}
