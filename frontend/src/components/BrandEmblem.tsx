/** Crisp vector official emblem inspired by the State Emblem & Cyber Intelligence crest. */
export default function BrandEmblem({
  className = "w-10 h-10",
  variant = "light",
}: {
  className?: string;
  variant?: "light" | "dark";
}) {
  const stroke = variant === "light" ? "#f1f5f9" : "#0f2442";
  const accent = variant === "light" ? "#e3b94a" : "#16325b";
  return (
    <svg
      viewBox="0 0 64 72"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top lion-capital silhouette */}
      <path
        d="M24 26c-2-5-2-11 2-15 2-2 4-2 6-2s4 0 6 2c4 4 4 10 2 15"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17 28c-3-4-3-10 1-14 2-2 4-2 6-1"
        stroke={stroke}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M47 28c3-4 3-10-1-14-2-2-4-2-6-1"
        stroke={stroke}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Crown / mane detail */}
      <circle cx="32" cy="17" r="3" stroke={stroke} strokeWidth="1.8" />
      <circle cx="22.5" cy="19.5" r="2.2" stroke={stroke} strokeWidth="1.6" />
      <circle cx="41.5" cy="19.5" r="2.2" stroke={stroke} strokeWidth="1.6" />
      {/* Abacus base */}
      <rect
        x="15"
        y="30"
        width="34"
        height="7"
        rx="2"
        stroke={stroke}
        strokeWidth="2"
      />
      {/* Ashoka Chakra wheel */}
      <circle cx="32" cy="45" r="7" stroke={accent} strokeWidth="2.2" />
      <circle cx="32" cy="45" r="1.8" fill={accent} />
      <path
        d="M32 38v14M25 45h14M27.2 40.2l9.6 9.6M36.8 40.2l-9.6 9.6"
        stroke={accent}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {/* Pedestal & motto bar */}
      <path
        d="M19 56h26M23 60h18"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <text
        x="32"
        y="68"
        textAnchor="middle"
        fill={stroke}
        fontSize="6.5"
        fontWeight="600"
        fontFamily="IBM Plex Sans, sans-serif"
      >
        सत्यमेव जयते
      </text>
    </svg>
  );
}
