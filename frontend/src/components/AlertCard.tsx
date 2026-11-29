import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  ExternalLink,
  Forward,
  Globe,
  Hash,
  Image as ImageIcon,
  Layers,
  Network,
  Phone,
  ShieldAlert,
  User,
} from "lucide-react";
import type { Alert } from "../api/client";
import type { AlertOccurrence } from "../utils/alertGrouping";
import { provenanceNote } from "../utils/provenance";
import {
  formatCategory,
  formatDateTime,
  formatEnumLabel,
  formatIdentType,
  formatProvenance,
  formatReasonCode,
  formatRelativeTime,
  formatSource,
  stripChannelPrefix,
} from "../utils/formatters";
import HighlightedText from "./HighlightedText";
import RiskBreakdownCard from "./RiskBreakdownCard";
import DispositionControls, {
  DISPOSITION_BADGE,
  formatDispositionLabel,
} from "./DispositionControls";

interface Props {
  alert: Alert;
  occurrences?: AlertOccurrence[];
  onReview: (id: number) => void;
  onInspectChannel?: (username: string) => void;
  onDispositionSet?: (alertId: number, newDisposition: string) => void;
  onSelectCategory?: (category: string) => void;
}

const IDENT_BADGE: Record<string, string> = {
  phone: "bg-red-50 text-red-700 border-red-200",
  upi: "bg-amber-50 text-amber-800 border-amber-200",
  handle: "bg-indigo-50 text-indigo-700 border-indigo-200",
  wallet_usdt: "bg-emerald-50 text-emerald-800 border-emerald-200",
  wallet_btc: "bg-orange-50 text-orange-800 border-orange-200",
  wallet_eth: "bg-blue-50 text-blue-800 border-blue-200",
  bank_account: "bg-slate-100 text-slate-800 border-slate-300",
  ifsc: "bg-slate-100 text-slate-700 border-slate-200",
  site: "bg-sky-50 text-sky-700 border-sky-200",
  email: "bg-teal-50 text-teal-700 border-teal-200",
};

const PROVENANCE_CLS: Record<"emerald" | "amber" | "slate", string> = {
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  slate: "bg-slate-100 text-slate-600 border-slate-200",
};

function CopyChip({
  value,
  badge,
  cls,
}: {
  value: string;
  badge: string;
  cls: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copy identifier value"
      className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border font-mono transition-colors hover:brightness-95 ${cls}`}
    >
      {badge === "Phone" ? (
        <Phone size={11} className="shrink-0" />
      ) : badge === "UPI" ? (
        <CreditCard size={11} className="shrink-0" />
      ) : badge === "Handle" ? (
        <User size={11} className="shrink-0" />
      ) : (
        <Globe size={11} className="shrink-0" />
      )}
      <span className="font-sans text-[10px] font-semibold uppercase tracking-wide opacity-75">
        {badge}
      </span>
      <span className="truncate max-w-[200px]">{value}</span>
      {copied ? (
        <Check size={11} className="text-emerald-600 shrink-0" />
      ) : (
        <Copy size={11} className="opacity-50 shrink-0" />
      )}
    </button>
  );
}

export default function AlertCard({
  alert,
  occurrences,
  onReview,
  onInspectChannel,
  onDispositionSet,
  onSelectCategory,
}: Props) {
  const [showForensics, setShowForensics] = useState(false);
  const [showDisposition, setShowDisposition] = useState(false);
  const [showFullText, setShowFullText] = useState(false);
  const [showFullOcr, setShowFullOcr] = useState(false);

  const isHigh = alert.risk_level === "HIGH";
  const pctScore = Math.round(alert.score * 100);

  const msg = alert.message;
  const rawText = msg.text ?? "";
  const isLongText = rawText.length > 420;
  const visibleText = isLongText && !showFullText ? rawText.slice(0, 420) + "..." : rawText;

  const ocrText = msg.ocr_text ?? "";
  const isLongOcr = ocrText.length > 260;
  const visibleOcr = isLongOcr && !showFullOcr ? ocrText.slice(0, 260) + "..." : ocrText;

  const postedDate = msg.created_at || alert.created_at;
  const ingestedDiffHours =
    msg.created_at && alert.created_at
      ? Math.abs(new Date(alert.created_at).getTime() - new Date(msg.created_at).getTime()) /
        3_600_000
      : 0;

  const cleanUsername = stripChannelPrefix(msg.channel_username);
  const cleanTitle = msg.channel_title?.trim() ?? "";
  const showDistinctTitle =
    cleanTitle.length > 0 &&
    stripChannelPrefix(cleanTitle).toLowerCase() !== cleanUsername.toLowerCase();

  const provenance = formatProvenance(msg.provenance_status);
  const provNote = provenanceNote(msg.provenance_status, msg.provenance_note);
  const reasonCodes = alert.evidence?.reason_codes ?? [];
  const matchedTerms = alert.evidence?.matched_terms ?? [];

  return (
    <article
      className={`tm-card overflow-hidden border-l-4 transition-shadow hover:shadow-md ${
        isHigh ? "border-l-red-600" : "border-l-amber-500"
      }`}
    >
      {/* Header Row */}
      <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
              isHigh
                ? "bg-red-50 text-red-700 border-red-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            <ShieldAlert size={11} />
            {alert.risk_level}
          </span>

          <span className="font-mono text-xs font-semibold text-navy-900 bg-navy-50 border border-navy-200 px-2 py-0.5 rounded-md tabular-nums">
            {pctScore}% ·{" "}
            {(alert.evidence?.risk_points ?? alert.score * 30).toFixed(1)}/30 pts
          </span>
          {alert.evidence?.risk_tier === "CRITICAL" && (
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-300">
              CRITICAL
            </span>
          )}

          {onInspectChannel ? (
            <button
              type="button"
              onClick={() => onInspectChannel(cleanUsername)}
              className="font-mono text-sm font-semibold text-navy-800 hover:text-navy-600 hover:underline inline-flex items-center gap-1"
            >
              @{cleanUsername}
              <ExternalLink size={12} className="opacity-60" />
            </button>
          ) : (
            <span className="font-mono text-sm font-semibold text-navy-800">
              @{cleanUsername}
            </span>
          )}

          {showDistinctTitle && (
            <span className="text-xs text-slate-600 truncate max-w-[220px]" title={cleanTitle}>
              {cleanTitle}
            </span>
          )}

          {occurrences && occurrences.length > 1 && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full"
              title="Identical message content seen across multiple channels"
            >
              <Layers size={11} />
              {occurrences.length} channels
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {alert.disposition && (
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                DISPOSITION_BADGE[alert.disposition] ??
                "bg-slate-100 text-slate-700 border border-slate-200"
              }`}
            >
              {formatDispositionLabel(alert.disposition)}
            </span>
          )}

          {alert.is_reviewed ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <CheckCircle2 size={11} />
              Reviewed
            </span>
          ) : (
            <span className="text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-0.5 rounded-full">
              Pending Review
            </span>
          )}

          {alert.lifecycle_state &&
            alert.lifecycle_state !== "active" &&
            alert.lifecycle_state !== "open" && (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full">
                {formatEnumLabel(alert.lifecycle_state)}
              </span>
            )}

          <div className="text-right text-[11px] text-slate-500 pl-1">
            <span title={`Posted: ${formatDateTime(postedDate)} | Ingested: ${formatDateTime(alert.created_at)}`}>
              Posted {formatDateTime(postedDate)} ({formatRelativeTime(postedDate)})
            </span>
            {ingestedDiffHours >= 1 && (
              <span className="hidden xl:inline text-slate-400">
                {" "}
                · Logged {formatRelativeTime(alert.created_at)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-5 space-y-3.5">
        {/* Category Pills + Source Meta */}
        <div className="flex flex-wrap items-center gap-1.5">
          {alert.categories.map((cat) =>
            onSelectCategory ? (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className="text-[11px] font-medium bg-white hover:bg-navy-50 text-slate-700 hover:text-navy-800 border border-slate-200 hover:border-navy-300 px-2.5 py-0.5 rounded-full transition-colors"
                title="Filter alerts by this category"
              >
                {formatCategory(cat)}
              </button>
            ) : (
              <span
                key={cat}
                className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full"
              >
                {formatCategory(cat)}
              </span>
            )
          )}

          {msg.source && (
            <span className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
              {formatSource(msg.source)}
            </span>
          )}

          {msg.forwarded_from && (
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
              <Forward size={11} />
              Forwarded from @{stripChannelPrefix(msg.forwarded_from)}
            </span>
          )}

          {msg.has_media && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
              <ImageIcon size={11} />
              Media attached
            </span>
          )}

          {alert.classification_state === "legacy" && (
            <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              Legacy score ({alert.scoring_version ?? "v1"})
            </span>
          )}
        </div>

        {/* Message Body */}
        {rawText ? (
          <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-3.5 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
            <HighlightedText text={visibleText} terms={matchedTerms} />
            {isLongText && (
              <button
                type="button"
                onClick={() => setShowFullText((v) => !v)}
                className="ml-2 text-xs font-medium text-navy-700 hover:underline"
              >
                {showFullText ? "Show less" : "Show full message"}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-500 italic">
            {msg.raw_content_redacted
              ? "Original raw content redacted after classification; cryptographic evidence hash retained."
              : "No text body recorded in this intercept."}
          </div>
        )}

        {/* OCR Evidence if extracted from image */}
        {ocrText && (
          <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                <ImageIcon size={12} /> Extracted Poster OCR Text
              </span>
              {isLongOcr && (
                <button
                  type="button"
                  onClick={() => setShowFullOcr((v) => !v)}
                  className="text-[11px] font-medium text-amber-900 hover:underline"
                >
                  {showFullOcr ? "Collapse" : "Expand"}
                </button>
              )}
            </div>
            <p className="text-xs font-mono text-slate-800 whitespace-pre-wrap break-words">
              <HighlightedText text={visibleOcr} terms={matchedTerms} />
            </p>
          </div>
        )}

        {/* Extracted Identifiers */}
        {msg.identifiers && msg.identifiers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {msg.identifiers.map((id, i) => (
              <CopyChip
                key={`${id.type}-${id.normalised}-${i}`}
                value={id.value}
                badge={formatIdentType(id.type)}
                cls={IDENT_BADGE[id.type] ?? "bg-slate-100 text-slate-700 border-slate-200"}
              />
            ))}
          </div>
        )}

        {/* Shared-identifier syndicate overlap */}
        {alert.shared_identifier_channels && alert.shared_identifier_channels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 bg-navy-50/50 border border-navy-200/70 rounded-lg px-3 py-2">
            <Network size={13} className="text-navy-700 shrink-0" />
            <span className="font-medium text-navy-900">Corroborated across linked channels:</span>
            {alert.shared_identifier_channels.slice(0, 6).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => onInspectChannel?.(stripChannelPrefix(ch))}
                className="font-mono text-[11px] bg-white border border-navy-200 text-navy-800 hover:bg-navy-100 px-2 py-0.5 rounded-md transition-colors"
              >
                @{stripChannelPrefix(ch)}
              </button>
            ))}
          </div>
        )}

        {/* Action Toolbar */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowForensics((v) => !v)}
              className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
            >
              {showForensics ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              Evidence & Provenance
            </button>

            <button
              type="button"
              onClick={() => setShowDisposition((v) => !v)}
              className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
            >
              {showDisposition ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              Set Disposition
            </button>

            {onInspectChannel && (
              <button
                type="button"
                onClick={() => onInspectChannel(cleanUsername)}
                className="tm-btn-sm bg-navy-50 hover:bg-navy-100 border-navy-200 text-navy-800"
              >
                <ExternalLink size={12} />
                Open Dossier
              </button>
            )}
          </div>

          {!alert.is_reviewed && (
            <button
              type="button"
              onClick={() => onReview(alert.id)}
              className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
            >
              <Check size={13} />
              Mark Reviewed
            </button>
          )}
        </div>

        {/* Forensics & Provenance Drawer */}
        {showForensics && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5 text-xs">
            {/* Reason codes & Signal breakdown */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="tm-label mr-1">Signals:</span>
                {reasonCodes.length > 0 ? (
                  reasonCodes.map((code) => (
                    <span
                      key={code}
                      className="bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md font-medium"
                    >
                      {formatReasonCode(code)}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">Classifier heuristic match</span>
                )}
              </div>

              {msg.provenance_status && (
                <span
                  className={`font-medium px-2 py-0.5 rounded-md border ${
                    PROVENANCE_CLS[provenance.tone]
                  }`}
                >
                  {provenance.label}
                </span>
              )}
            </div>

            {provNote && (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {provNote}
              </p>
            )}

            {/* Matched lexicon terms */}
            {matchedTerms.length > 0 && (
              <div>
                <p className="tm-label mb-1.5">Matched Lexicon Terms</p>
                <div className="flex flex-wrap gap-1.5">
                  {matchedTerms.map((t, idx) => (
                    <span
                      key={`${t.term}-${idx}`}
                      className="font-mono bg-white border border-amber-200 text-slate-800 px-2 py-0.5 rounded-md inline-flex items-center gap-1.5"
                    >
                      <span className="font-semibold text-amber-900">{t.term}</span>
                      <span className="text-[10px] text-slate-400 font-sans">
                        {formatCategory(t.category)} · {t.weight.toFixed(2)}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* 30-Point Risk Breakdown Matrix (when scored by risk_30pt_v1) */}
            {alert.evidence?.risk_engine && (
              <RiskBreakdownCard breakdown={alert.evidence.risk_engine} compact />
            )}

            {/* Scoring Telemetry & Hashes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                <p className="tm-label mb-1">Classifier Metrics</p>
                <div className="flex justify-between text-slate-600">
                  <span>Final Score</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {(alert.evidence.final_score ?? alert.score).toFixed(3)}
                  </span>
                </div>
                {alert.evidence.ml_score != null && (
                  <div className="flex justify-between text-slate-600">
                    <span>ML Confidence</span>
                    <span className="font-mono text-slate-900">
                      {alert.evidence.ml_score.toFixed(3)}
                    </span>
                  </div>
                )}
                {alert.evidence.category_confidence != null && (
                  <div className="flex justify-between text-slate-600">
                    <span>Category / Intent</span>
                    <span className="font-mono text-slate-900">
                      {alert.evidence.category_confidence.toFixed(2)} /{" "}
                      {(alert.evidence.intent_confidence ?? 0).toFixed(2)}
                    </span>
                  </div>
                )}
                {alert.evidence.negative_context_penalty ? (
                  <div className="flex justify-between text-amber-700">
                    <span>Benign Context Guard Penalty</span>
                    <span className="font-mono">
                      -{alert.evidence.negative_context_penalty.toFixed(2)}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1 font-mono text-[11px]">
                <p className="tm-label font-sans mb-1">Chain of Custody Hashes</p>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span className="font-sans text-slate-500">Message ID</span>
                  <span>#{msg.telegram_msg_id}</span>
                </div>
                {msg.evidence_hash && (
                  <div className="flex items-center justify-between gap-2 text-slate-600">
                    <span className="font-sans text-slate-500 flex items-center gap-1">
                      <Hash size={10} /> Evidence
                    </span>
                    <span className="truncate max-w-[180px]" title={msg.evidence_hash}>
                      {msg.evidence_hash}
                    </span>
                  </div>
                )}
                {msg.original_text_hash && (
                  <div className="flex items-center justify-between gap-2 text-slate-600">
                    <span className="font-sans text-slate-500">Text SHA-256</span>
                    <span className="truncate max-w-[180px]" title={msg.original_text_hash}>
                      {msg.original_text_hash}
                    </span>
                  </div>
                )}
                {msg.media_hash && (
                  <div className="flex items-center justify-between gap-2 text-slate-600">
                    <span className="font-sans text-slate-500">Media SHA-256</span>
                    <span className="truncate max-w-[180px]" title={msg.media_hash}>
                      {msg.media_hash}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Duplicate Occurrences Across Channels */}
            {occurrences && occurrences.length > 1 && (
              <div className="bg-white border border-slate-200 rounded-lg p-3">
                <p className="tm-label mb-2">
                  Cross-Channel Occurrences ({occurrences.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                  {occurrences.map((occ) => (
                    <button
                      key={occ.alert_id}
                      type="button"
                      onClick={() => onInspectChannel?.(stripChannelPrefix(occ.channel_username))}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-navy-50 border border-slate-200 text-left transition-colors"
                    >
                      <span className="font-mono text-navy-800 truncate">
                        @{stripChannelPrefix(occ.channel_username)}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {Math.round(occ.score * 100)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Disposition Controls Drawer */}
        {showDisposition && (
          <DispositionControls
            targetType="alert"
            targetId={alert.id}
            currentDisposition={alert.disposition ?? null}
            onDispositionSet={(newDisposition) => {
              onDispositionSet?.(alert.id, newDisposition);
            }}
          />
        )}
      </div>
    </article>
  );
}
