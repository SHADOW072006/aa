function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface HighlightedTextProps {
  text: string;
  terms: Array<string | { term: string }>;
  highlightClassName?: string;
}

/** Highlight matched keywords or search terms cleanly inside message text. */
export default function HighlightedText({
  text,
  terms,
  highlightClassName = "bg-amber-100 text-amber-950 font-medium rounded-[3px] px-0.5 ring-1 ring-amber-300/70",
}: HighlightedTextProps) {
  const needles = Array.from(
    new Set(
      terms
        .map((t) => (typeof t === "string" ? t : t.term).replace(/^emoji:/, "").trim())
        .filter((t) => Array.from(t).length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (!needles.length || !text) return <>{text}</>;

  let re: RegExp;
  try {
    re = new RegExp(`(${needles.map(escapeRegExp).join("|")})`, "gi");
  } catch {
    return <>{text}</>;
  }

  const parts = text.split(re);
  const lower = new Set(needles.map((n) => n.toLowerCase()));

  return (
    <>
      {parts.map((part, i) =>
        part && lower.has(part.toLowerCase()) ? (
          <mark key={i} className={highlightClassName}>
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
