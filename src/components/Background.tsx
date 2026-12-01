import type { CSSProperties } from "react";

// Soft drifting blobs, sparkles and leaves behind every page. Decorative only; off for reduced motion (see globals.css).
const blob = (color: string, size: string, pos: CSSProperties, animation: string, opacity: number) => ({ color, size, pos, animation, opacity });
const BLOBS = [
  blob("#C8F169", "52vmax", { top: "-18vmax", left: "-14vmax" }, "glDrift1 26s ease-in-out infinite", 0.55),
  blob("#FF8F6B", "34vmax", { top: "8vh", right: "-12vmax" }, "glDrift2 32s ease-in-out infinite", 0.32),
  blob("#CDB8FF", "44vmax", { bottom: "-20vmax", left: "22vw" }, "glDrift3 38s ease-in-out infinite", 0.45),
  blob("#FFD25A", "26vmax", { top: "46vh", left: "-8vmax" }, "glDrift2 30s ease-in-out infinite reverse", 0.3),
];
const SPARKS: [string, number, CSSProperties, string][] = [
  ["#FF8F6B", 26, { top: "18vh", left: "78vw" }, "glFloat 9s ease-in-out infinite alternate"],
  ["#0B7A4B", 16, { top: "64vh", left: "88vw" }, "glFloat 12s ease-in-out infinite alternate-reverse"],
  ["#FF8F6B", 14, { top: "82vh", left: "8vw" }, "glFloat 10s ease-in-out infinite alternate"],
  ["#CDB8FF", 22, { top: "34vh", left: "4vw" }, "glFloat 14s ease-in-out infinite alternate"],
];
const LEAVES: [number, CSSProperties, string][] = [
  [90, { top: "70vh", right: "6vw" }, "glFloat 18s ease-in-out infinite alternate"],
  [60, { top: "12vh", left: "46vw" }, "glFloat 22s ease-in-out infinite alternate-reverse"],
];

export function Background() {
  return (
    <div className="gl-bg" aria-hidden="true">
      {BLOBS.map((b, i) => (
        <div key={i} className="gl-blob gl-anim" style={{ width: b.size, height: b.size, background: b.color, opacity: b.opacity, animation: b.animation, ...b.pos }} />
      ))}
      {SPARKS.map(([c, s, pos, a], i) => (
        <svg key={i} className="gl-anim" width={s} height={s} viewBox="0 0 24 24" style={{ position: "absolute", animation: a, ...pos }}>
          <path d="M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z" fill={c} />
        </svg>
      ))}
      {LEAVES.map(([s, pos, a], i) => (
        <svg key={i} className="gl-anim" width={s} height={s} viewBox="0 0 40 40" style={{ position: "absolute", opacity: 0.16, animation: a, ...pos }}>
          <path d="M8 34 C8 18 18 6 34 6 C34 22 24 34 9 34 Z" fill="#0B7A4B" />
        </svg>
      ))}
      <div className="gl-dots" />
    </div>
  );
}
