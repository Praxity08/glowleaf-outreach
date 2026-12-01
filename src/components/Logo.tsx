/** Glowleaf mark: a leaf on a lime "glow", with one peach sparkle. */
export function LogoMark({ size = 30, label }: { size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx="20" cy="21" r="17" fill="#C8F169" />
      <path d="M11 29 C11 18 18 11 30 11 C30 22 23 29 12 29 Z" fill="#0B7A4B" />
      <path d="M12.5 27.5 L24 17" stroke="#C8F169" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M33 1 L34.4 5.6 L39 7 L34.4 8.4 L33 13 L31.6 8.4 L27 7 L31.6 5.6 Z" fill="#FF8F6B" />
    </svg>
  );
}
