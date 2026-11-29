import { format, formatDistanceToNow, formatDistanceToNowStrict } from "date-fns";

/** Parse backend ISO/SQLite UTC timestamps accurately into local Date. */
export function parseApiDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const isoLike = trimmed.includes(" ") && !trimmed.includes("T") ? trimmed.replace(" ", "T") : trimmed;
  const withTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(isoLike) ? isoLike : `${isoLike}Z`;
  const dt = new Date(withTz);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Format an ISO timestamp as `29 Nov 2026, 00:13` consistently app-wide. */
export function formatDateTime(value?: string | Date | null): string {
  const dt = parseApiDate(value);
  if (!dt) return "—";
  return format(dt, "d MMM yyyy, HH:mm");
}

/** Format an ISO timestamp as a crisp relative distance (`5 days ago`). */
export function formatRelativeTime(value?: string | Date | null, strict = false): string {
  const dt = parseApiDate(value);
  if (!dt) return "—";
  return strict
    ? formatDistanceToNowStrict(dt, { addSuffix: true })
    : formatDistanceToNow(dt, { addSuffix: true });
}

/** Humanise a snake_case category slug (`account_sale` -> `Account sale`). */
export function formatCategory(raw: string): string {
  const clean = raw.replace(/_/g, " ").trim();
  if (!clean) return "Uncategorised";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Humanise an underscore/snake_case enum (`sale_or_supply` -> `Sale or supply`). */
export function formatEnumLabel(raw?: string | null): string {
  if (!raw) return "—";
  const clean = raw.replace(/_/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const SOURCE_LABELS: Record<string, string> = {
  csv_import: "CSV Import",
  json_import: "JSON Import",
  telegram_export: "Telegram Export",
  social_import: "Social Import",
  telegram_live: "Live Telegram",
  live_telegram: "Live Telegram",
  scanner: "Channel Scanner",
};

export function formatSource(src?: string | null): string {
  if (!src) return "Telegram";
  return SOURCE_LABELS[src.toLowerCase()] ?? formatEnumLabel(src);
}

const REASON_LABELS: Record<string, string> = {
  CATEGORY_ANCHOR: "Category match",
  SALE_OR_RENT_INTENT: "Sale / rent intent",
  RECRUITMENT_INTENT: "Recruitment intent",
  PAYMENT_OR_CTA_SIGNAL: "Payment / CTA signal",
  CONTACT_IDENTIFIER_PRESENT: "Contact identifier",
  MULTI_CATEGORY_CORROBORATION: "Multi-category match",
  BUYER_INQUIRY_CONTEXT: "Buyer inquiry context",
  OCR_CORROBORATION: "OCR poster evidence",
  NEGATIVE_CONTEXT_PENALTY: "Benign context guard",
  KEYWORD_ONLY_CAP: "Keyword-only cap",
  EMOJI_CODE_PAIR: "Coded emoji pair",
};

export function formatReasonCode(code: string): string {
  return REASON_LABELS[code] ?? formatEnumLabel(code.toLowerCase());
}

export function formatProvenance(status?: string | null): {
  label: string;
  tone: "emerald" | "amber" | "slate";
} {
  switch (status) {
    case "verified_hashes":
      return { label: "Verified SHA-256", tone: "emerald" };
    case "hash_backfilled":
      return { label: "Hash recorded", tone: "slate" };
    case "unverifiable_media":
      return { label: "Media unavailable", tone: "amber" };
    case "missing_content":
      return { label: "Content unavailable", tone: "amber" };
    default:
      return { label: formatEnumLabel(status), tone: "slate" };
  }
}

export function formatGraphLabel(raw: string, type?: string): string {
  if (raw.startsWith("ch:")) return `@${raw.slice(3)}`;
  if (raw.startsWith("channel::")) return `@${raw.slice(9)}`;
  if (type === "channel" && !raw.startsWith("@")) return `@${raw}`;
  return raw;
}

export function formatChannelHandle(raw: string): string {
  const clean = raw.replace(/^ch:/, "").replace(/^channel::/, "").replace(/^@/, "").trim();
  return clean ? `@${clean}` : "—";
}

export function stripChannelPrefix(raw: string): string {
  return raw.replace(/^ch:/, "").replace(/^channel::/, "").replace(/^@/, "").trim();
}

export const IDENT_LABEL_MAP: Record<string, string> = {
  phone: "Phone",
  upi: "UPI",
  handle: "Handle",
  wallet_usdt: "USDT Wallet",
  wallet_btc: "BTC Wallet",
  wallet_eth: "ETH Wallet",
  bank_account: "Bank A/C",
  ifsc: "IFSC",
  bank_card: "Card",
  site: "Website",
  email: "Email",
  imei: "IMEI",
  location: "Location",
};

export function formatIdentType(t: string): string {
  return IDENT_LABEL_MAP[t] ?? formatEnumLabel(t);
}
