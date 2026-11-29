import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RefreshCw, Search, ShieldAlert, X } from "lucide-react";
import { fetchAlerts, reviewAlert } from "../api/client";
import type { Alert } from "../api/client";
import AlertCard from "../components/AlertCard";
import ChannelDetailModal from "../components/ChannelDetailModal";
import PageHeader from "../components/PageHeader";
import { groupAlerts } from "../utils/alertGrouping";
import { formatCategory } from "../utils/formatters";

const PAGE_SIZE = 25;

const STANDARD_CATEGORIES = [
  "drug_sale",
  "financial_fraud",
  "mule_account",
  "carding",
  "forged_documents",
  "arms",
  "sim_cards",
  "counterfeit",
  "gambling",
  "extortion",
  "cybercrime",
];

export default function AlertsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [riskFilter, setRiskFilter] = useState<string>(searchParams.get("risk") ?? "");
  const [reviewedFilter, setReviewedFilter] = useState<string>(searchParams.get("reviewed") ?? "");
  const [lifecycleFilter, setLifecycleFilter] = useState<string>("active");
  const [dispositionFilter, setDispositionFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>(searchParams.get("category") ?? "");
  const [searchQuery, setSearchQuery] = useState<string>(searchParams.get("q") ?? "");
  const [sortBy, setSortBy] = useState<"score_desc" | "score_asc" | "newest" | "oldest">(
    "score_desc"
  );
  const [groupDuplicates, setGroupDuplicates] = useState<boolean>(true);
  const [inspectChannel, setInspectChannel] = useState<string | null>(null);

  // Sync URL ?category= changes when navigating from Dashboard or header
  useEffect(() => {
    const urlCat = searchParams.get("category") ?? "";
    const urlRisk = searchParams.get("risk") ?? "";
    const urlReviewed = searchParams.get("reviewed") ?? "";
    const urlQ = searchParams.get("q") ?? "";
    if (urlCat !== categoryFilter) setCategoryFilter(urlCat);
    if (urlRisk !== riskFilter) setRiskFilter(urlRisk);
    if (urlReviewed !== reviewedFilter) setReviewedFilter(urlReviewed);
    if (urlQ !== searchQuery) setSearchQuery(urlQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const updateCategory = (nextCat: string) => {
    setCategoryFilter(nextCat);
    const next = new URLSearchParams(searchParams);
    if (nextCat) next.set("category", nextCat);
    else next.delete("category");
    setSearchParams(next, { replace: true });
  };

  const load = useCallback(
    async (skip = 0) => {
      if (skip === 0) setLoading(true);
      else setLoadingMore(true);

      try {
        const params: Record<string, string | boolean | number> = {
          skip,
          limit: PAGE_SIZE,
          sort_by: sortBy,
        };
        if (riskFilter) params.risk_level = riskFilter;
        if (reviewedFilter === "true") params.reviewed = true;
        if (reviewedFilter === "false") params.reviewed = false;
        if (lifecycleFilter && lifecycleFilter !== "all") {
          params.lifecycle_state = lifecycleFilter;
        }
        const data = await fetchAlerts(params);
        if (skip === 0) setAlerts(data);
        else setAlerts((prev) => [...prev, ...data]);
        setHasMore(data.length === PAGE_SIZE);
        setError(null);
      } catch (err) {
        console.error(err);
        setError("Could not fetch flagged alerts from the backend.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [riskFilter, reviewedFilter, lifecycleFilter, sortBy]
  );

  useEffect(() => {
    load(0);
  }, [load]);

  const handleReview = async (id: number) => {
    await reviewAlert(id);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_reviewed: true } : a)));
  };

  const handleDispositionSet = (alertId: number, newDisposition: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, disposition: newDisposition } : a))
    );
  };

  const availableCategories = useMemo(() => {
    const seen = new Set<string>(STANDARD_CATEGORIES);
    for (const a of alerts) {
      for (const c of a.categories ?? []) seen.add(c);
    }
    return Array.from(seen).sort((a, b) => formatCategory(a).localeCompare(formatCategory(b)));
  }, [alerts]);

  const compareAlerts = useCallback(
    (a: Alert, b: Alert) => {
      const scoreA = a.evidence?.risk_points ?? a.score * 30;
      const scoreB = b.evidence?.risk_points ?? b.score * 30;
      const timeA = new Date(a.created_at).getTime() || 0;
      const timeB = new Date(b.created_at).getTime() || 0;
      switch (sortBy) {
        case "score_asc":
          return scoreA !== scoreB ? scoreA - scoreB : timeB - timeA;
        case "newest":
          return timeB - timeA;
        case "oldest":
          return timeA - timeB;
        case "score_desc":
        default:
          return scoreB !== scoreA ? scoreB - scoreA : timeB - timeA;
      }
    },
    [sortBy]
  );

  const displayedAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = alerts.filter((a) => {
      if (dispositionFilter === "__none__" && a.disposition != null) return false;
      if (
        dispositionFilter &&
        dispositionFilter !== "__none__" &&
        a.disposition !== dispositionFilter
      ) {
        return false;
      }
      if (categoryFilter && !(a.categories ?? []).includes(categoryFilter)) {
        return false;
      }
      if (q) {
        const haystack = [
          a.message.channel_username,
          a.message.channel_title ?? "",
          a.message.text ?? "",
          a.message.ocr_text ?? "",
          ...(a.categories ?? []),
          ...(a.message.identifiers ?? []).map((i) => i.value),
          ...(a.evidence?.matched_terms ?? []).map((t) => t.term),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    return [...filtered].sort(compareAlerts);
  }, [alerts, dispositionFilter, categoryFilter, searchQuery, compareAlerts]);

  const grouped = useMemo(() => {
    if (!groupDuplicates) return null;
    const groups = groupAlerts(displayedAlerts);
    return [...groups].sort((g1, g2) => compareAlerts(g1.representative, g2.representative));
  }, [displayedAlerts, groupDuplicates, compareAlerts]);

  const highCount = displayedAlerts.filter((a) => a.risk_level === "HIGH").length;
  const unreviewedCount = displayedAlerts.filter((a) => !a.is_reviewed).length;

  const hasActiveFilters = Boolean(
    riskFilter ||
      reviewedFilter ||
      dispositionFilter ||
      categoryFilter ||
      searchQuery ||
      lifecycleFilter !== "active" ||
      sortBy !== "score_desc"
  );

  const clearAllFilters = () => {
    setRiskFilter("");
    setReviewedFilter("");
    setLifecycleFilter("active");
    setDispositionFilter("");
    setSortBy("score_desc");
    setSearchQuery("");
    updateCategory("");
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        section="Triage & Monitoring"
        title="Flagged Alerts"
        description="Inspect classified Telegram intercepts, corroborate shared crime networks, and assign analyst dispositions."
        icon={ShieldAlert}
        actions={
          <button
            type="button"
            onClick={() => load(0)}
            disabled={loading}
            className="tm-btn-secondary text-xs"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh Queue
          </button>
        }
      />

      {/* Quick Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Matching Alerts</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {displayedAlerts.length}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Grouped Campaigns</div>
          <div className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {grouped ? grouped.length : displayedAlerts.length}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">High Severity</div>
          <div className="text-xl font-bold text-red-700 tabular-nums mt-0.5">{highCount}</div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Pending Review</div>
          <div className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
            {unreviewedCount}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="tm-card p-4 mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter @channel, text, phone, UPI..."
              className="tm-input w-full pl-9 pr-8 py-1.5 text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                aria-label="Clear filter text"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => updateCategory(e.target.value)}
            className="tm-select text-xs py-2"
            aria-label="Filter by crime category"
          >
            <option value="">All Categories</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {formatCategory(c)}
              </option>
            ))}
          </select>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="tm-select text-xs py-2"
            aria-label="Filter by risk level"
          >
            <option value="">All Risk Levels</option>
            <option value="HIGH">HIGH Only</option>
            <option value="MEDIUM">MEDIUM Only</option>
          </select>

          <select
            value={reviewedFilter}
            onChange={(e) => setReviewedFilter(e.target.value)}
            className="tm-select text-xs py-2"
            aria-label="Filter by review status"
          >
            <option value="">All Review States</option>
            <option value="false">Pending Review</option>
            <option value="true">Reviewed</option>
          </select>

          <select
            value={dispositionFilter}
            onChange={(e) => setDispositionFilter(e.target.value)}
            className="tm-select text-xs py-2"
            aria-label="Filter by disposition"
          >
            <option value="">All Dispositions</option>
            <option value="__none__">Undispositioned</option>
            <option value="confirmed_threat">Confirmed Threat</option>
            <option value="false_positive">False Positive</option>
            <option value="needs_review">Needs Review</option>
            <option value="escalated">Escalated</option>
          </select>

          <select
            value={lifecycleFilter}
            onChange={(e) => setLifecycleFilter(e.target.value)}
            className="tm-select text-xs py-2"
            aria-label="Filter by lifecycle"
          >
            <option value="active">Active Lifecycle</option>
            <option value="all">All Lifecycle</option>
            <option value="resolved">Resolved Only</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "score_desc" | "score_asc" | "newest" | "oldest")
            }
            className="tm-select text-xs py-2 font-medium text-navy-900"
            aria-label="Sort alerts"
          >
            <option value="score_desc">Sort: Highest Risk Score</option>
            <option value="score_asc">Sort: Lowest Risk Score</option>
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={groupDuplicates}
              onChange={(e) => setGroupDuplicates(e.target.checked)}
              className="rounded border-slate-300 text-navy-800 focus:ring-navy-500"
            />
            Group duplicate messages posted across multiple channels
          </label>

          <div className="flex items-center gap-2">
            {categoryFilter && (
              <button
                type="button"
                onClick={() => updateCategory("")}
                className="inline-flex items-center gap-1 text-xs font-medium bg-navy-50 border border-navy-200 text-navy-800 px-2.5 py-1 rounded-full"
              >
                Category: {formatCategory(categoryFilter)}
                <X size={12} />
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-navy-700 hover:underline"
              >
                Reset all filters
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="tm-card p-5 animate-pulse space-y-3">
              <div className="flex justify-between">
                <div className="h-4 bg-slate-200 rounded w-1/3" />
                <div className="h-4 bg-slate-200 rounded w-1/5" />
              </div>
              <div className="h-16 bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      ) : displayedAlerts.length === 0 ? (
        <div className="tm-card text-center py-16 px-4">
          <p className="text-base font-semibold text-slate-700">No alerts match your filters</p>
          <p className="text-sm text-slate-500 mt-1">
            Try clearing active category or review filters, or run a channel scan to ingest more
            messages.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-4 tm-btn-secondary text-xs"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {grouped
            ? grouped.map((g) => (
                <AlertCard
                  key={g.representative.id}
                  alert={g.representative}
                  occurrences={g.occurrences}
                  onReview={handleReview}
                  onInspectChannel={setInspectChannel}
                  onDispositionSet={handleDispositionSet}
                  onSelectCategory={updateCategory}
                />
              ))
            : displayedAlerts.map((a) => (
                <AlertCard
                  key={a.id}
                  alert={a}
                  onReview={handleReview}
                  onInspectChannel={setInspectChannel}
                  onDispositionSet={handleDispositionSet}
                  onSelectCategory={updateCategory}
                />
              ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => load(alerts.length)}
                disabled={loadingMore}
                className="tm-btn-secondary text-sm px-6"
              >
                {loadingMore ? "Loading more..." : "Load More Alerts"}
              </button>
            </div>
          )}
        </div>
      )}

      {inspectChannel && (
        <ChannelDetailModal
          usernameOrId={inspectChannel}
          onClose={() => setInspectChannel(null)}
          onWatchStatusChange={() => load(0)}
        />
      )}
    </div>
  );
}
