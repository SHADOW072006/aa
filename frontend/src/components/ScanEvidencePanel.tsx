import { useState, useEffect, useCallback } from "react";
import { ChevronDown, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { fetchEvidence } from "../api/evidence";
import type { ScanEvidence } from "../api/evidence";
import { provenanceNote } from "../utils/provenance";
import { formatCategory, formatProvenance, formatRelativeTime } from "../utils/formatters";
import DispositionControls, {
  DISPOSITION_BADGE,
  formatDispositionLabel,
} from "./DispositionControls";

interface ScanEvidencePanelProps {
  scanJobId?: number;
  channelUsername?: string;
}

function scoreColor(score: number): string {
  if (score >= 0.8) return "text-red-700";
  if (score >= 0.5) return "text-amber-700";
  return "text-emerald-700";
}

function scoreBg(score: number): string {
  if (score >= 0.8) return "bg-red-50 text-red-700 border border-red-200";
  if (score >= 0.5) return "bg-amber-50 text-amber-700 border border-amber-200";
  return "bg-emerald-50 text-emerald-700 border border-emerald-200";
}

const RISK_BADGE: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border border-red-200",
  MEDIUM: "bg-amber-50 text-amber-700 border border-amber-200",
  LOW: "bg-emerald-50 text-emerald-700 border border-emerald-200",
};

const TIER_BADGE: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800 border border-red-300",
  HIGH: "bg-orange-50 text-orange-700 border border-orange-200",
  MEDIUM: "bg-amber-50 text-amber-700 border border-amber-200",
  LOW: "bg-navy-50 text-navy-700 border border-navy-200",
};

const PROVENANCE_TONE_CLS: Record<"emerald" | "amber" | "slate", string> = {
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  slate: "bg-slate-100 text-slate-600 border-slate-200",
};

interface EvidenceRowProps {
  item: ScanEvidence;
  onDispositionSet: (id: number, newDisposition: string) => void;
}

function EvidenceRow({ item, onDispositionSet }: EvidenceRowProps) {
  const [expanded, setExpanded] = useState(false);

  const displayText = item.normalised_text ?? item.raw_text ?? "";
  const timestamp = formatRelativeTime(item.message_timestamp);
  const prov = formatProvenance(item.provenance_status);
  const provNote = provenanceNote(item.provenance_status, item.provenance_note);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
      <button
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className="shrink-0 text-slate-400">
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </span>

        <span className="font-mono text-xs font-medium text-navy-700 w-32 shrink-0 truncate">
          @{item.channel_username}
        </span>

        <span className="font-mono text-xs text-slate-400 w-20 shrink-0 tabular-nums">
          #{item.telegram_message_id}
        </span>

        <span
          className={`text-xs font-mono font-bold w-12 shrink-0 tabular-nums ${scoreColor(
            item.classifier_score
          )}`}
        >
          {item.classifier_score.toFixed(2)}
        </span>

        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full w-20 shrink-0 text-center ${
            RISK_BADGE[item.risk_level] ?? "bg-slate-100 text-slate-700 border border-slate-200"
          }`}
        >
          {item.risk_level}
        </span>

        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full w-20 shrink-0 text-center ${
            TIER_BADGE[item.severity_tier] ?? "bg-slate-100 text-slate-700 border border-slate-200"
          }`}
        >
          {item.severity_tier}
        </span>

        <span className="text-xs text-slate-600 flex-1 truncate font-mono">
          {item.seed_term ?? "—"}
        </span>

        {item.disposition ? (
          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
              DISPOSITION_BADGE[item.disposition] ??
              "bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            {formatDispositionLabel(item.disposition)}
          </span>
        ) : (
          <span className="text-xs text-slate-400 shrink-0 w-24 text-center">Pending</span>
        )}

        <span className="text-xs text-slate-500 shrink-0 w-28 text-right">{timestamp}</span>
      </button>

      {expanded && (
        <div className="bg-slate-50/60 border-t border-slate-200 p-4 space-y-4">
          {displayText ? (
            <div>
              <p className="tm-label mb-1.5">
                {item.normalised_text ? "Normalised Content" : "Raw Content"}
              </p>
              <pre className="text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded-lg p-3 whitespace-pre-wrap break-words leading-relaxed">
                {displayText}
              </pre>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">No message text available.</p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="tm-label">Classifier Score</span>
            <span
              className={`text-xs font-bold font-mono px-2.5 py-0.5 rounded-full ${scoreBg(
                item.classifier_score
              )}`}
            >
              {item.classifier_score.toFixed(2)}
            </span>
            {item.provenance_status && (
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  PROVENANCE_TONE_CLS[prov.tone]
                }`}
              >
                {prov.label}
              </span>
            )}
          </div>

          {provNote && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {provNote}
            </p>
          )}

          {item.categories && (
            <div>
              <p className="tm-label mb-1.5">Categories</p>
              <div className="flex flex-wrap gap-1.5">
                {item.categories
                  .split(",")
                  .map((c) => c.trim())
                  .filter(Boolean)
                  .map((cat) => (
                    <span
                      key={cat}
                      className="text-xs bg-white text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full font-medium"
                    >
                      {formatCategory(cat)}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {item.matched_terms && (
            <div>
              <p className="tm-label mb-1.5">Matched Terms</p>
              <div className="flex flex-wrap gap-1.5">
                {item.matched_terms
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .map((term) => (
                    <span
                      key={term}
                      className="text-xs bg-amber-50 border border-amber-200 text-amber-900 px-2 py-0.5 rounded font-mono"
                    >
                      {term}
                    </span>
                  ))}
              </div>
            </div>
          )}

          <div>
            <p className="tm-label mb-2">Analyst Disposition</p>
            <DispositionControls
              targetType="evidence"
              targetId={item.id}
              currentDisposition={item.disposition}
              onDispositionSet={(newDisposition) => onDispositionSet(item.id, newDisposition)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScanEvidencePanel({
  scanJobId,
  channelUsername,
}: ScanEvidencePanelProps) {
  const [evidence, setEvidence] = useState<ScanEvidence[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEvidence({
        scan_job_id: scanJobId,
        channel_username: channelUsername,
        limit: 50,
      });
      setEvidence(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load evidence.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [scanJobId, channelUsername]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDispositionSet = useCallback(
    (id: number, newDisposition: string) => {
      setEvidence((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, disposition: newDisposition } : item
        )
      );
      load();
    },
    [load]
  );

  const HEADERS = [
    { label: "", width: "w-4" },
    { label: "Channel", width: "w-32" },
    { label: "Msg ID", width: "w-20" },
    { label: "Score", width: "w-12" },
    { label: "Risk", width: "w-20" },
    { label: "Tier", width: "w-20" },
    { label: "Seed Term", width: "flex-1" },
    { label: "Disposition", width: "w-24 text-center" },
    { label: "Time", width: "w-28 text-right" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <span>Captured Scan Evidence</span>
          {channelUsername && (
            <span className="text-navy-700 font-mono text-xs bg-navy-50 border border-navy-200 px-2 py-0.5 rounded-full">
              @{channelUsername}
            </span>
          )}
        </h3>
        <button
          onClick={load}
          disabled={loading}
          className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
          title="Refresh evidence"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-slate-500 text-sm py-8 justify-center bg-white border border-slate-200 rounded-xl">
          <Loader2 size={16} className="animate-spin text-navy-700" />
          <span>Loading evidence...</span>
        </div>
      )}

      {!loading && error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {!loading && !error && evidence.length === 0 && (
        <div className="text-sm text-slate-500 text-center py-8 bg-white border border-slate-200 rounded-xl">
          No flagged scan evidence captured for this query yet.
        </div>
      )}

      {!loading && evidence.length > 0 && (
        <>
          <div className="hidden md:flex items-center gap-3 px-4 pb-1 border-b border-slate-200">
            {HEADERS.map((h, i) => (
              <span key={i} className={`tm-label ${h.width}`}>
                {h.label}
              </span>
            ))}
          </div>

          <div className="space-y-2">
            {evidence.map((item) => (
              <EvidenceRow
                key={item.id}
                item={item}
                onDispositionSet={handleDispositionSet}
              />
            ))}
          </div>

          <p className="text-xs text-slate-500 text-right tabular-nums">
            Showing {evidence.length} item{evidence.length !== 1 ? "s" : ""}
          </p>
        </>
      )}
    </div>
  );
}
