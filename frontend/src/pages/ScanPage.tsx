import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileDown,
  FolderOpen,
  Play,
  Plus,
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
import ScanEvidencePanel from "../components/ScanEvidencePanel";
import {
  formatCategory,
  formatDateTime,
  formatRelativeTime,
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

function ProgressBar({ value, max }: { value: number; max: number }) {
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

function ResultRow({
  result,
  jobId,
  onAdded,
  onInspect,
}: {
  result: ChannelScanResult;
  jobId: number;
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
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-mono font-semibold text-red-700">
                      {Math.round(msg.score * 100)}% risk
                    </span>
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

  const loadJobs = useCallback(async () => {
    try {
      const data = await fetchScanJobs();
      setJobs(data);
      if (data.length > 0 && !activeJob) {
        setActiveJob(data[0]);
      }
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

  // Poll active running job
  useEffect(() => {
    if (!activeJob || (activeJob.status !== "running" && activeJob.status !== "pending")) return;
    const t = setInterval(async () => {
      try {
        const [updated, partialResults] = await Promise.all([
          fetchScanJob(activeJob.id),
          fetchScanResults(activeJob.id, {
            risk_level: riskFilter || undefined,
            category: categoryFilter || undefined,
            search: searchQuery.trim() || undefined,
          }).catch(() => [] as ChannelScanResult[]),
        ]);
        setActiveJob(updated);
        setResults(partialResults);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        if (updated.status === "done" || updated.status === "failed" || updated.status === "interrupted") {
          clearInterval(t);
          void fetchScanJobs().then(setJobs).catch(() => {});
        }
      } catch {
        clearInterval(t);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [activeJob, riskFilter, categoryFilter, searchQuery]);

  // Load results when active job or filters change
  useEffect(() => {
    if (!activeJob || activeJob.status !== "done") {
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
  }, [activeJob, riskFilter, categoryFilter, searchQuery]);

  const handleStartScan = async () => {
    setScanning(true);
    setScanError(null);
    try {
      const seeds = customSeeds
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const resp = await runScan(seeds);
      const job = await fetchScanJob(resp.job_id);
      setActiveJob(job);
      setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setResults([]);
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

  const isRunning = activeJob?.status === "running" || activeJob?.status === "pending";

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
        {/* Left: Scan Launcher + Job History */}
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
              disabled={scanning || isRunning}
              className="tm-btn-primary w-full py-2.5 text-sm"
            >
              <Play size={14} />
              {scanning ? "Starting Scan..." : isRunning ? "Scan Running..." : "Start Scan"}
            </button>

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

          {/* Scan Job History */}
          <div className="tm-card p-4 space-y-3">
            <h3 className="tm-label">Recent Scan Jobs</h3>
            {jobs.length === 0 ? (
              <p className="text-xs text-slate-500">No scans executed yet.</p>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                {jobs.map((job) => (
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
                      <span className="font-mono text-xs font-bold text-slate-900">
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
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Job Progress + Discovered Channels + Evidence */}
        <div className="lg:col-span-3 space-y-5">
          {activeJob && (
            <div className="tm-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Clock size={16} className="text-navy-700" />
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
                    {activeJob.seed_terms.length} target{activeJob.seed_terms.length !== 1 ? "s" : ""}
                  </span>
                  {isRunning && (
                    <button
                      type="button"
                      onClick={async () => {
                        const cancelled = await cancelScanJob(activeJob.id);
                        setActiveJob(cancelled);
                        setJobs((prev) => prev.map((j) => (j.id === cancelled.id ? cancelled : j)));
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

              {isRunning && (
                <ProgressBar
                  value={activeJob.total_channels_scanned}
                  max={Math.max(activeJob.total_channels_found, 1)}
                />
              )}

              {activeJob.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-lg">
                  Error: {activeJob.error}
                </div>
              )}
            </div>
          )}

          {activeJob?.status === "done" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Discovered Channels ({results.length})
                  </h2>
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
                <div className="tm-card text-center py-14 text-slate-500 text-sm">
                  No channels matched the filter criteria.
                </div>
              ) : (
                <div>
                  {results.map((r) => (
                    <ResultRow
                      key={r.id}
                      result={r}
                      jobId={activeJob.id}
                      onAdded={handleAdded}
                      onInspect={(un) => setInspectUsername(un)}
                    />
                  ))}
                </div>
              )}

              <div className="pt-2">
                <ScanEvidencePanel scanJobId={activeJob.id} />
              </div>
            </div>
          )}

          {!activeJob && (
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
