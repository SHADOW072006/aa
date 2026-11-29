import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileDown,
  FolderOpen,
  Info,
  Loader2,
  Play,
  Plus,
  Radio,
  ScanSearch,
  Search,
  Square,
  Users,
} from "lucide-react";
import {
  addChannelFromScan,
  cancelScanJob,
  downloadAuthenticatedPdf,
  fetchDefaultSeeds,
  fetchScanJob,
  fetchScanJobs,
  fetchScanResults,
  getScanJobPdfUrl,
  getScanResultPdfUrl,
  runScan,
} from "../api/client";
import type { ChannelScanResult, ScanJob } from "../api/client";
import ChannelDetailModal from "../components/ChannelDetailModal";
import HighlightedText from "../components/HighlightedText";
import PageHeader from "../components/PageHeader";
import RiskBreakdownCard from "../components/RiskBreakdownCard";
import ScanEvidencePanel from "../components/ScanEvidencePanel";
import {
  formatCategory,
  formatDateTime,
  formatRelativeTime,
  parseApiDate,
  stripChannelPrefix,
} from "../utils/formatters";

const RISK_STYLE: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
  LOW: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const TIER_STYLE: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800 border-red-300",
  HIGH: "bg-orange-50 text-orange-700 border-orange-200",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
  LOW: "bg-navy-50 text-navy-700 border-navy-200",
};

function notifyScanStateChanged() {
  window.dispatchEvent(new CustomEvent("tm:scan-state-changed"));
}

function formatElapsed(startIso?: string | null, nowMs?: number): string {
  const start = parseApiDate(startIso);
  if (!start) return "00:00";
  const diffSec = Math.max(0, Math.floor(((nowMs ?? Date.now()) - start.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function ProgressBar({
  value,
  max,
  indeterminate = false,
}: {
  value: number;
  max: number;
  indeterminate?: boolean;
}) {
  if (indeterminate) {
    return (
      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden relative">
        <div className="bg-navy-800 h-2 rounded-full tm-scan-sweep" />
      </div>
    );
  }
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
      <div
        className="bg-navy-800 h-2 rounded-full transition-all duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function ScanLoadingScreen({
  job,
  launching,
  hasPartialResults,
  elapsedMs,
  pendingTargets,
}: {
  job: ScanJob | null;
  launching: boolean;
  hasPartialResults: boolean;
  elapsedMs: number;
  pendingTargets: string[];
}) {
  const found = job?.total_channels_found ?? 0;
  const scanned = job?.total_channels_scanned ?? 0;
  const analyzed = job?.total_messages_scanned ?? 0;
  const flagged = job?.total_flagged ?? 0;
  const targets = job?.seed_terms?.length ? job.seed_terms : pendingTargets;

  const pct = found > 0 ? Math.min(100, Math.round((scanned / found) * 100)) : null;
  const phaseBadge = launching
    ? "INITIALIZING SCAN"
    : job?.status === "pending"
    ? "CONNECTING SESSION"
    : found === 0
    ? "DISCOVERING TARGETS"
    : "DEEP-SCANNING CHANNELS";

  const headline = launching
    ? "Launching Channel Reconnaissance Job…"
    : job?.status === "pending"
    ? "Connecting Telegram Reconnaissance Session…"
    : found === 0
    ? "Resolving Target Channels & Discovery Hubs…"
    : scanned === 0
    ? `Found ${found} Channel${found !== 1 ? "s" : ""} — Deep-Scanning Posts & GPU OCR…`
    : `Scanned ${scanned} of ${found} Channel${found !== 1 ? "s" : ""} — Live Intelligence Streaming`;

  const description = launching
    ? "Submitting targets to the background scanner queue. Other dashboard tabs and scan history remain ready."
    : found === 0
    ? "Checking explicit @handles / t.me links and searching public Telegram hubs across the active seed list."
    : "Downloading recent public messages, running CUDA EasyOCR on posters, scoring narcotics/arms/mule indicators, and extracting contacts.";

  const step1Done = !launching && (found > 0 || scanned > 0);
  const step2Active = !launching && (found > 0 || analyzed > 0);
  const step3Active = !launching && (analyzed > 0 || flagged > 0);

  return (
    <div className="space-y-4">
      <div
        className={`tm-card overflow-hidden border-navy-200/90 ${
          hasPartialResults ? "p-4" : "p-6"
        } bg-gradient-to-br from-white via-slate-50/70 to-navy-50/40`}
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            {/* Non-blocking scoped radar spinner */}
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
              <span
                className="absolute inset-0 rounded-full border-2 border-navy-200 border-t-navy-800 animate-spin"
                aria-hidden="true"
              />
              <span
                className="w-9 h-9 rounded-full bg-navy-900/5 border border-navy-200/80 text-navy-800 flex items-center justify-center animate-pulse"
                aria-hidden="true"
              >
                <ScanSearch size={18} />
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-navy-900 text-white">
                  <Radio size={10} className="animate-pulse" />
                  {phaseBadge}
                </span>
                {job && (
                  <span className="text-xs font-mono font-semibold text-navy-800 bg-navy-50 border border-navy-200 px-2 py-0.5 rounded-full tabular-nums">
                    Elapsed {formatElapsed(job.started_at ?? job.created_at, elapsedMs)}
                  </span>
                )}
                {pct !== null && (
                  <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                    {pct}% complete
                  </span>
                )}
              </div>

              <h3 className="text-base font-semibold text-slate-900 leading-snug">{headline}</h3>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">{description}</p>
            </div>
          </div>
        </div>

        {/* Determinate or sweeping radar progress bar */}
        <div className="mt-4 space-y-1.5">
          <ProgressBar
            value={scanned}
            max={Math.max(found, 1)}
            indeterminate={launching || found === 0}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
            <span>
              {found > 0
                ? `${scanned} / ${found} channels completed · ${analyzed.toLocaleString()} messages · ${flagged} flagged`
                : `Resolving ${targets.length || "catalogue"} target${targets.length !== 1 ? "s" : ""}…`}
            </span>
            <span className="font-medium text-navy-800">Refreshing every 2.5s</span>
          </div>
        </div>

        {/* 3-stage pipeline breakdown */}
        {!hasPartialResults && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
            {[
              {
                step: "1. Discovery",
                detail: step1Done
                  ? `${found} channel${found !== 1 ? "s" : ""} queued`
                  : "Resolving handles & seeds",
                state: step1Done ? "done" : "active",
              },
              {
                step: "2. Deep-Scan & OCR",
                detail: step2Active
                  ? `${scanned} scanned · ${analyzed.toLocaleString()} msgs`
                  : "Waiting for target resolution",
                state: step2Active ? "active" : "waiting",
              },
              {
                step: "3. Threat Classification",
                detail: step3Active
                  ? `${flagged} flagged hit${flagged !== 1 ? "s" : ""} extracted`
                  : "Scoring & entity linking",
                state: step3Active ? "active" : "waiting",
              },
            ].map((item) => {
              const cls =
                item.state === "done"
                  ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                  : item.state === "active"
                  ? "bg-white border-navy-200 text-slate-900 shadow-sm"
                  : "bg-slate-50/70 border-slate-200 text-slate-500";
              return (
                <div key={item.step} className={`rounded-xl border px-3.5 py-2.5 ${cls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{item.step}</span>
                    {item.state === "done" ? (
                      <Check size={13} className="text-emerald-600 shrink-0" />
                    ) : item.state === "active" ? (
                      <Loader2 size={13} className="text-navy-700 animate-spin shrink-0" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] opacity-80 mt-0.5 tabular-nums">{item.detail}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Queued target preview + non-blocking guidance */}
        <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          {targets.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1">
                Queue:
              </span>
              {targets.slice(0, 5).map((t) => (
                <span
                  key={t}
                  className="text-[11px] font-mono bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md max-w-[180px] truncate"
                >
                  {t}
                </span>
              ))}
              {targets.length > 5 && (
                <span className="text-[11px] text-slate-500 font-medium">
                  +{targets.length - 5} more
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] font-mono text-slate-500">
              Active discovery seed catalogue
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
            <Info size={12} className="text-navy-700 shrink-0" />
            Non-blocking scan — other tabs, targets &amp; job history remain active.
          </span>
        </div>
      </div>

      {/* Shimmer placeholders before the first channel result arrives */}
      {!hasPartialResults && (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="tm-card px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-11 h-7 rounded-lg bg-slate-200/90 shrink-0" />
                <div className="space-y-2 flex-1 max-w-md">
                  <div className="flex items-center gap-2">
                    <div className="h-3.5 w-36 rounded bg-slate-200" />
                    <div className="h-3.5 w-14 rounded-full bg-slate-100" />
                    <div className="h-3.5 w-16 rounded-full bg-slate-100" />
                  </div>
                  <div className="h-3 w-52 rounded bg-slate-100" />
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <div className="h-7 w-16 rounded-lg bg-slate-100" />
                <div className="h-7 w-14 rounded-lg bg-slate-100" />
                <div className="h-7 w-16 rounded-lg bg-slate-200/80" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ResultRow({
  result,
  jobId,
  jobDone,
  onAdded,
  onInspect,
}: {
  result: ChannelScanResult;
  jobId: number;
  jobDone: boolean;
  onAdded: (resultId: number) => void;
  onInspect: (username: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(result.already_monitored);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleAdd = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setAdding(true);
    try {
      await addChannelFromScan(jobId, result.id);
      setAdded(true);
      onAdded(result.id);
    } finally {
      setAdding(false);
    }
  };

  const handleExportPdf = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setDownloadingPdf(true);
    try {
      await downloadAuthenticatedPdf(
        getScanResultPdfUrl(result.id),
        `telemonitor_${result.channel_username}_dossier.pdf`
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const cleanU = stripChannelPrefix(result.channel_username);
  const cleanTitle = result.channel_title?.trim() ?? "";
  const showDistinctTitle =
    cleanTitle.length > 0 &&
    stripChannelPrefix(cleanTitle).toLowerCase() !== cleanU.toLowerCase();

  return (
    <div className="tm-card overflow-hidden mb-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className="w-full text-left px-4 py-3.5 hover:bg-slate-50/80 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold shrink-0 tabular-nums ${
              RISK_STYLE[result.risk_level] ?? RISK_STYLE.LOW
            }`}
          >
            {Math.round(result.avg_score * 100)}%
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-navy-900 truncate">
                @{cleanU}
              </span>
              {showDistinctTitle && (
                <span className="text-xs text-slate-600 truncate max-w-[220px]">
                  {cleanTitle}
                </span>
              )}
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  RISK_STYLE[result.risk_level] ?? RISK_STYLE.LOW
                }`}
              >
                {result.risk_level}
              </span>
              {result.severity_tier && (
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    TIER_STYLE[result.severity_tier] ??
                    "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {result.severity_tier}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
              <span>
                {result.flagged_count} flagged / {result.messages_scanned} scanned
              </span>
              {result.member_count != null && (
                <span className="inline-flex items-center gap-1">
                  <Users size={11} /> {result.member_count.toLocaleString()}
                </span>
              )}
              {result.seed_term && (
                <span className="font-mono text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                  seed: {result.seed_term}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect(cleanU);
            }}
            className="tm-btn-sm bg-navy-50 hover:bg-navy-100 border-navy-200 text-navy-800"
          >
            <FolderOpen size={12} />
            Dossier
          </button>

          {jobDone && (
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={downloadingPdf}
            className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
            title="Export channel PDF"
          >
            <FileDown size={12} />
            {downloadingPdf ? "..." : "PDF"}
          </button>
          )}

          {added ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <Check size={12} /> Tracked
            </span>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              disabled={adding}
              className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
            >
              <Plus size={12} />
              {adding ? "Adding..." : "Track"}
            </button>
          )}

          <span className="text-slate-400 pl-1">
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3">
          {result.risk_explanation && (
            <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <strong className="text-slate-900">Assessment:</strong> {result.risk_explanation}
            </p>
          )}

          {result.top_categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {result.top_categories.map((cat) => (
                <span
                  key={cat}
                  className="text-[11px] bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-medium"
                >
                  {formatCategory(cat)}
                </span>
              ))}
            </div>
          )}

          {result.top_identifiers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {result.top_identifiers.map((id, i) => (
                <span
                  key={`${id.type}-${id.value}-${i}`}
                  className="text-[11px] font-mono bg-navy-50 text-navy-900 border border-navy-200 px-2 py-0.5 rounded-md"
                >
                  {id.type}: {id.value}
                </span>
              ))}
            </div>
          )}

          {result.sample_messages.length > 0 && (
            <div className="space-y-2">
              <p className="tm-label">Flagged Sample Intercepts</p>
              {result.sample_messages.slice(0, 3).map((msg, i) => (
                <div
                  key={i}
                  className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between text-slate-500 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-red-700">
                        {msg.risk_points != null
                          ? `${msg.risk_points.toFixed(1)} / 30 pts (${Math.round(msg.score * 100)}%)`
                          : `${Math.round(msg.score * 100)}% risk`}
                      </span>
                      {msg.risk_tier && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            TIER_STYLE[msg.risk_tier] ?? "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {msg.risk_tier}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {msg.views != null && (
                        <span className="inline-flex items-center gap-1">
                          <Eye size={11} /> {msg.views.toLocaleString()}
                        </span>
                      )}
                      {msg.date && <span>{formatDateTime(msg.date)}</span>}
                    </div>
                  </div>
                  <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                    <HighlightedText text={msg.text} terms={msg.matched_terms ?? []} />
                  </p>
                  {msg.risk_engine && (
                    <div className="pt-1">
                      <RiskBreakdownCard breakdown={msg.risk_engine} compact />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ScanPage() {
  const [jobs, setJobs] = useState<ScanJob[]>([]);
  const [activeJob, setActiveJob] = useState<ScanJob | null>(null);
  const [results, setResults] = useState<ChannelScanResult[]>([]);
  const [riskFilter, setRiskFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [customSeeds, setCustomSeeds] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [defaultSeeds, setDefaultSeeds] = useState<string[]>([]);
  const [seedCountsByCategory, setSeedCountsByCategory] = useState<Record<string, number>>({});
  const [showSeeds, setShowSeeds] = useState(false);
  const [inspectUsername, setInspectUsername] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(() => Date.now());

  const loadJobs = useCallback(async () => {
    try {
      const data = await fetchScanJobs();
      setJobs(data);
      if (data.length > 0 && !activeJob) {
        const live = data.find((j) => j.status === "running" || j.status === "pending");
        setActiveJob(live ?? data[0]);
      }
      notifyScanStateChanged();
    } catch {
      // ignore initial offline load
    }
  }, [activeJob]);

  useEffect(() => {
    loadJobs();
    fetchDefaultSeeds()
      .then((d) => {
        setDefaultSeeds(d.seeds ?? []);
        setSeedCountsByCategory(d.by_category ?? {});
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runningJobs = useMemo(
    () => jobs.filter((j) => j.status === "running" || j.status === "pending"),
    [jobs]
  );
  const hasAnyRunning = runningJobs.length > 0;
  const isRunning = activeJob?.status === "running" || activeJob?.status === "pending";
  const backgroundRunningJob = runningJobs.find((j) => j.id !== activeJob?.id) ?? null;

  // Live 1-second timer tick only while viewing a running/launching scan
  useEffect(() => {
    if (!isRunning && !scanning) return;
    setElapsedMs(Date.now());
    const t = setInterval(() => setElapsedMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isRunning, scanning]);

  // Poll ALL running/pending jobs + active job results so history & scanner never stall
  useEffect(() => {
    const idsToPoll = Array.from(
      new Set([
        ...runningJobs.map((j) => j.id),
        ...(activeJob && (activeJob.status === "running" || activeJob.status === "pending")
          ? [activeJob.id]
          : []),
      ])
    );
    if (idsToPoll.length === 0) return;

    const pollTick = async () => {
      try {
        const updatedJobs = await Promise.all(
          idsToPoll.map((id) => fetchScanJob(id).catch(() => null))
        );
        const valid = updatedJobs.filter((j): j is ScanJob => j !== null);
        if (valid.length === 0) return;

        const byId = new Map(valid.map((j) => [j.id, j]));
        setJobs((prev) => prev.map((j) => byId.get(j.id) ?? j));

        if (activeJob && byId.has(activeJob.id)) {
          const updatedActive = byId.get(activeJob.id)!;
          setActiveJob(updatedActive);
          const partialResults = await fetchScanResults(updatedActive.id, {
            risk_level: riskFilter || undefined,
            category: categoryFilter || undefined,
            search: searchQuery.trim() || undefined,
          }).catch(() => null);
          if (partialResults) setResults(partialResults);
        }

        const anyFinishedNow = valid.some(
          (j) => j.status === "done" || j.status === "failed" || j.status === "interrupted"
        );
        if (anyFinishedNow) {
          notifyScanStateChanged();
          void fetchScanJobs().then(setJobs).catch(() => {});
        }
      } catch {
        // retry on next tick
      }
    };

    const t = setInterval(pollTick, 2500);
    return () => clearInterval(t);
  }, [runningJobs, activeJob, riskFilter, categoryFilter, searchQuery]);

  // Load results whenever active job or filters change (including partial results on running/interrupted jobs)
  useEffect(() => {
    if (
      !activeJob ||
      (activeJob.status !== "done" &&
        activeJob.status !== "running" &&
        activeJob.status !== "interrupted")
    ) {
      setResults([]);
      return;
    }
    fetchScanResults(activeJob.id, {
      risk_level: riskFilter || undefined,
      category: categoryFilter || undefined,
      search: searchQuery.trim() || undefined,
    })
      .then(setResults)
      .catch(() => setResults([]));
  }, [activeJob?.id, activeJob?.status, riskFilter, categoryFilter, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsedTargetList = useMemo(
    () =>
      customSeeds
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    [customSeeds]
  );

  const handleStartScan = async () => {
    setScanning(true);
    setScanError(null);
    setResults([]);
    try {
      const resp = await runScan(parsedTargetList);
      const job = await fetchScanJob(resp.job_id);
      setActiveJob(job);
      setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      notifyScanStateChanged();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setScanError(e?.response?.data?.detail ?? e?.message ?? "Failed to start channel scan.");
    } finally {
      setScanning(false);
    }
  };

  const handleExportFullScanPdf = () => {
    if (!activeJob) return;
    void downloadAuthenticatedPdf(
      getScanJobPdfUrl(activeJob.id),
      `telemonitor_scan_${activeJob.id}_report.pdf`
    );
  };

  const handleAdded = (resultId: number) => {
    setResults((prev) =>
      prev.map((r) => (r.id === resultId ? { ...r, already_monitored: true } : r))
    );
  };

  const jobStatusStyle = (status: ScanJob["status"]) => {
    switch (status) {
      case "done":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "running":
        return "bg-navy-50 text-navy-800 border-navy-200 animate-pulse";
      case "interrupted":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "failed":
        return "bg-red-50 text-red-700 border-red-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  const hasStreamedChannels =
    !scanning &&
    activeJob !== null &&
    (results.length > 0 || activeJob.total_channels_scanned > 0);

  const showResultsList =
    !scanning &&
    activeJob !== null &&
    (activeJob.status === "done" ||
      activeJob.status === "interrupted" ||
      (isRunning && hasStreamedChannels));

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        section="Collection Operations"
        title="Channel Scanner & Discovery"
        description="Run targeted channel deep-scans by @handle or t.me link, or discover illicit trade networks across Telegram using keyword seeds."
        icon={ScanSearch}
      />

      {inspectUsername && (
        <ChannelDetailModal
          usernameOrId={inspectUsername}
          onClose={() => setInspectUsername(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Left: Always-Interactive Scan Launcher + Job History */}
        <div className="lg:col-span-1 space-y-4">
          <div className="tm-card p-5 space-y-3.5">
            <div>
              <h2 className="font-semibold text-sm text-slate-900">Scan Targets</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter <span className="font-mono text-navy-800">t.me/link</span> or{" "}
                <span className="font-mono text-navy-800">@username</span> to deep-scan a channel, or
                topic keywords to discover matching hubs.
              </p>
            </div>

            <textarea
              value={customSeeds}
              onChange={(e) => setCustomSeeds(e.target.value)}
              placeholder={
                "t.me/link or @username  → deep-scan that channel\nkeyword  → discover channels by topic\n(one target per line, empty = discovery seeds)"
              }
              rows={6}
              className="tm-input w-full text-xs font-mono leading-relaxed resize-y"
            />

            {scanError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {scanError}
              </div>
            )}

            <button
              type="button"
              onClick={handleStartScan}
              disabled={scanning}
              className="tm-btn-primary w-full py-2.5 text-sm"
            >
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              {scanning ? "Starting Scan..." : hasAnyRunning ? "Run New Scan" : "Start Scan"}
            </button>

            {hasAnyRunning && !scanning && (
              <p className="text-[11px] text-navy-800 bg-navy-50/80 border border-navy-200/80 rounded-lg px-2.5 py-1.5 leading-snug">
                {runningJobs.length} background scan{runningJobs.length !== 1 ? "s" : ""} active. You
                can inspect past jobs or queue another scan without blocking.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowSeeds((v) => !v)}
              className="w-full text-xs text-slate-500 hover:text-navy-800 py-1 font-medium transition-colors"
            >
              {showSeeds ? "Hide" : "Preview"} discovery seed library ({defaultSeeds.length})
            </button>

            {showSeeds && (
              <div className="max-h-44 overflow-y-auto bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1">
                {defaultSeeds.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      setCustomSeeds((prev) => (prev.trim() ? `${prev.trim()}\n${s}` : s))
                    }
                    className="block w-full text-left text-xs font-mono text-slate-700 hover:text-navy-900 hover:bg-white px-2 py-1 rounded truncate transition-colors"
                    title="Click to append seed to targets"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Scan Job History — stays unlocked while scans run */}
          <div className="tm-card p-4 space-y-3">
            <h3 className="tm-label">Recent Scan Jobs</h3>
            {jobs.length === 0 ? (
              <p className="text-xs text-slate-500">No scans executed yet.</p>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                {jobs.map((job) => {
                  const jobLive = job.status === "running" || job.status === "pending";
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => setActiveJob(job)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        activeJob?.id === job.id
                          ? "bg-navy-50/70 border-navy-300 shadow-sm"
                          : "bg-slate-50 border-slate-200 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                          {jobLive && (
                            <Loader2 size={11} className="text-navy-700 animate-spin shrink-0" />
                          )}
                          Job #{job.id}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${jobStatusStyle(
                            job.status
                          )}`}
                        >
                          {job.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 tabular-nums">
                        {job.total_channels_scanned} scanned · {job.total_flagged} flagged
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatRelativeTime(job.created_at)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Scoped Active Scanner Loading Screen / Results */}
        <div className="lg:col-span-3 space-y-5">
          {backgroundRunningJob && !scanning && (
            <div className="tm-card px-4 py-3 bg-navy-50/80 border-navy-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-navy-900">
                <Loader2 size={14} className="animate-spin text-navy-700 shrink-0" />
                <span>
                  <strong>Scan Job #{backgroundRunningJob.id}</strong> is running in the background
                  {" · "}
                  <span className="tabular-nums">
                    {backgroundRunningJob.total_channels_scanned} scanned,{" "}
                    {backgroundRunningJob.total_flagged} flagged
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveJob(backgroundRunningJob)}
                className="tm-btn-sm bg-white hover:bg-navy-100 border-navy-300 text-navy-900"
              >
                View Live Scanner
              </button>
            </div>
          )}

          {!scanning && activeJob && (
            <div className="tm-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {isRunning ? (
                    <Loader2 size={16} className="text-navy-700 animate-spin" />
                  ) : (
                    <Clock size={16} className="text-navy-700" />
                  )}
                  <h2 className="font-semibold text-base text-slate-900">
                    Scan Job #{activeJob.id}
                  </h2>
                  <span
                    className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${jobStatusStyle(
                      activeJob.status
                    )}`}
                  >
                    {activeJob.status}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">
                    {activeJob.seed_terms.length} target
                    {activeJob.seed_terms.length !== 1 ? "s" : ""}
                  </span>
                  {isRunning && (
                    <button
                      type="button"
                      onClick={async () => {
                        const cancelled = await cancelScanJob(activeJob.id);
                        setActiveJob(cancelled);
                        setJobs((prev) =>
                          prev.map((j) => (j.id === cancelled.id ? cancelled : j))
                        );
                        notifyScanStateChanged();
                      }}
                      className="tm-btn-sm bg-red-50 hover:bg-red-100 border-red-300 text-red-700"
                    >
                      <Square size={11} /> Stop Scan
                    </button>
                  )}
                  {activeJob.status === "done" && (
                    <button
                      type="button"
                      onClick={handleExportFullScanPdf}
                      className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                    >
                      <FileDown size={13} /> PDF Report
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  ["Channels Found", activeJob.total_channels_found, "text-navy-800"],
                  ["Channels Scanned", activeJob.total_channels_scanned, "text-slate-900"],
                  ["Messages Analyzed", activeJob.total_messages_scanned, "text-indigo-700"],
                  ["Flagged Hits", activeJob.total_flagged, "text-red-700"],
                ].map(([label, val, cls]) => (
                  <div
                    key={label as string}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3"
                  >
                    <p className="tm-label">{label}</p>
                    <p className={`text-2xl font-bold tabular-nums mt-0.5 ${cls}`}>{val}</p>
                  </div>
                ))}
              </div>

              {activeJob.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-lg">
                  Error: {activeJob.error}
                </div>
              )}
            </div>
          )}

          {(scanning || isRunning) && (
            <ScanLoadingScreen
              job={scanning ? null : activeJob}
              launching={scanning}
              hasPartialResults={hasStreamedChannels}
              elapsedMs={elapsedMs}
              pendingTargets={parsedTargetList}
            />
          )}

          {showResultsList && activeJob && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {isRunning
                      ? `Discovered Channels So Far (${results.length})`
                      : `Discovered Channels (${results.length})`}
                  </h2>
                  {isRunning && (
                    <span className="text-[11px] font-medium text-navy-700 bg-navy-50 border border-navy-200 px-2 py-0.5 rounded-full">
                      Updating Live
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Filter channel or seed..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="tm-input pl-8 py-1.5 text-xs w-48"
                    />
                  </div>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="tm-select text-xs py-1.5"
                  >
                    <option value="">All Categories</option>
                    <option value="cybercrime">Cybercrime</option>
                    <option value="financial_fraud">Financial / Mules</option>
                    <option value="drug_sale">Narcotics</option>
                    <option value="arms">Weapons / Arms</option>
                    <option value="forged">Forged Documents</option>
                    <option value="counterfeit">Fake Currency</option>
                    <option value="gambling">Betting / Gambling</option>
                    <option value="extortion">Extortion / Blackmail</option>
                  </select>

                  <select
                    value={riskFilter}
                    onChange={(e) => setRiskFilter(e.target.value)}
                    className="tm-select text-xs py-1.5"
                  >
                    <option value="">All Risk Levels</option>
                    <option value="HIGH">HIGH Only</option>
                    <option value="MEDIUM">MEDIUM Only</option>
                    <option value="LOW">LOW Only</option>
                  </select>
                </div>
              </div>

              {results.length === 0 ? (
                activeJob.total_channels_found === 0 &&
                !searchQuery &&
                !categoryFilter &&
                !riskFilter &&
                !isRunning ? (
                  <div className="tm-card p-6 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-900">
                      No public channels matched this query in Telegram&apos;s directory
                    </p>
                    <p className="text-xs text-slate-600 max-w-xl mx-auto leading-relaxed">
                      Telegram search only indexes public channel titles/usernames and blocks some
                      explicit terms. For deep analysis of a specific group use its{" "}
                      <span className="font-mono text-navy-800">@username</span> or{" "}
                      <span className="font-mono text-navy-800">t.me/link</span>, or try
                      Telegram-indexed 1–2 word discovery phrases:
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {[
                        "chill zone",
                        "party supplies",
                        "kartoos",
                        "air gun",
                        "gaming fund",
                        "aadhar",
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() =>
                            setCustomSeeds((prev) =>
                              prev.trim() ? `${prev.trim()}\n${suggestion}` : suggestion
                            )
                          }
                          className="text-xs font-mono bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 px-2.5 py-1 rounded-md transition-colors"
                        >
                          + {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="tm-card text-center py-14 text-slate-500 text-sm">
                    No channels matched the filter criteria.
                  </div>
                )
              ) : (
                <div>
                  {results.map((r) => (
                    <ResultRow
                      key={r.id}
                      result={r}
                      jobId={activeJob.id}
                      jobDone={activeJob.status === "done" || activeJob.status === "interrupted"}
                      onAdded={handleAdded}
                      onInspect={(un) => setInspectUsername(un)}
                    />
                  ))}
                </div>
              )}

              {(activeJob.status === "done" || activeJob.status === "interrupted") && (
                <div className="pt-2">
                  <ScanEvidencePanel scanJobId={activeJob.id} />
                </div>
              )}
            </div>
          )}

          {!scanning && !activeJob && (
            <div className="tm-card p-6 space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-navy-900 text-white flex items-center justify-center shrink-0">
                  <ScanSearch size={20} />
                </div>
                <div>
                  <h2 className="font-semibold text-base text-slate-900">
                    How Discovery Reconnaissance Works
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Illicit Telegram storefronts rarely advertise using explicit keywords in their
                    channel names. <strong className="text-slate-900">Seed discovery</strong> queries
                    adjacent gateway funnels and coded storefront keywords,{" "}
                    <strong className="text-slate-900">deep-scan</strong> captures recent public
                    posts, <strong className="text-slate-900">crime classification</strong> extracts
                    phones, UPIs, handles, and crypto wallets, and{" "}
                    <strong className="text-slate-900">BFS network expansion</strong> links related
                    channels offline.
                  </p>
                </div>
              </div>

              <div>
                <p className="tm-label mb-2.5">
                  Active Seed Catalogue ({defaultSeeds.length} seeds)
                </p>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[
                    { key: "drugs", label: "Drugs & Narcotics", accent: "border-l-emerald-600" },
                    { key: "arms", label: "Arms & Ammunition", accent: "border-l-red-600" },
                    { key: "fake_documents", label: "Forged Documents", accent: "border-l-amber-500" },
                    { key: "mule_accounts", label: "Mule Accounts", accent: "border-l-navy-700" },
                    { key: "cards", label: "ATM / Carding", accent: "border-l-indigo-600" },
                    { key: "sim_cards", label: "Pre-Activated SIMs", accent: "border-l-sky-600" },
                  ].map((cat) => (
                    <div
                      key={cat.key}
                      className={`bg-slate-50 border border-slate-200 border-l-4 ${cat.accent} rounded-xl p-3 flex items-center justify-between`}
                    >
                      <span className="text-xs font-medium text-slate-700">{cat.label}</span>
                      <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                        {seedCountsByCategory[cat.key] ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
