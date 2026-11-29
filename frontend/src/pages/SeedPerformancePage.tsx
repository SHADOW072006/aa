import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  createSeed,
  deactivateSeed,
  fetchSeeds,
  getSeedPerformance,
  updateSeed,
} from "../api/seeds";
import type { SeedCreate, SeedPerformance, SeedProfile } from "../api/seeds";
import PageHeader from "../components/PageHeader";
import { formatCategory, formatEnumLabel } from "../utils/formatters";

const PAGE_SIZE = 20;

const CATEGORIES = [
  "drugs",
  "arms",
  "fake_documents",
  "mule_accounts",
  "cards",
  "sim_cards",
  "general",
] as const;

const INTENT_TYPES = [
  "buy_sell",
  "channel_discovery",
  "recruitment",
  "service",
] as const;

const CATEGORY_BADGE: Record<string, string> = {
  drugs: "bg-emerald-50 text-emerald-700 border-emerald-200",
  arms: "bg-red-50 text-red-700 border-red-200",
  fake_documents: "bg-amber-50 text-amber-800 border-amber-200",
  mule_accounts: "bg-navy-50 text-navy-800 border-navy-200",
  cards: "bg-indigo-50 text-indigo-700 border-indigo-200",
  sim_cards: "bg-sky-50 text-sky-700 border-sky-200",
  general: "bg-slate-100 text-slate-700 border-slate-200",
};

function priorityLabel(p: number): { label: string; cls: string } {
  if (p >= 3) return { label: `P${p} Critical`, cls: "bg-red-50 text-red-700 border-red-200" };
  if (p === 2) return { label: "P2 High", cls: "bg-amber-50 text-amber-800 border-amber-200" };
  return { label: `P${p} Normal`, cls: "bg-slate-100 text-slate-700 border-slate-200" };
}

function SeedPerformanceDetail({ seedId }: { seedId: number }) {
  const [perf, setPerf] = useState<SeedPerformance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getSeedPerformance(seedId)
      .then((d) => {
        if (!cancelled) setPerf(d);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load seed performance.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seedId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 py-4 px-2">
        <Loader2 size={14} className="animate-spin text-navy-700" />
        <span>Loading variant telemetry...</span>
      </div>
    );
  }

  if (error) {
    return <p className="text-xs text-red-700 py-2">{error}</p>;
  }

  if (!perf) return null;

  const channelsFound = perf.total_channels_found ?? perf.total_executions ?? 0;
  const alertsProduced = perf.alert_count ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="tm-label">Variants</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-0.5 tabular-nums">
            {perf.total_variants}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="tm-label">Channels Found</div>
          <div className="text-xl font-bold font-mono text-navy-800 mt-0.5 tabular-nums">
            {channelsFound}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="tm-label">Channels Tracked</div>
          <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5 tabular-nums">
            {perf.total_channels_added}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="tm-label">Alerts / FP Rate</div>
          <div className="text-xl font-bold font-mono text-amber-700 mt-0.5 tabular-nums">
            {alertsProduced}
            {perf.reviewed_fp_rate != null && (
              <span className="text-xs font-normal text-slate-500 ml-1">
                ({Math.round(perf.reviewed_fp_rate * 100)}% FP)
              </span>
            )}
          </div>
        </div>
      </div>

      {perf.variants.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 px-3 font-semibold uppercase tracking-wider text-[10px]">
                  Variant Query
                </th>
                <th className="py-2 px-3 font-semibold uppercase tracking-wider text-[10px]">
                  Type
                </th>
                <th className="py-2 px-3 font-semibold uppercase tracking-wider text-[10px] text-right">
                  Channels Found
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perf.variants.map((v, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3 font-mono text-slate-800">{v.variant_text}</td>
                  <td className="py-2 px-3 text-slate-500">{formatEnumLabel(v.variant_type)}</td>
                  <td className="py-2 px-3 font-mono font-semibold text-right text-slate-900">
                    {v.executions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-slate-500 italic">No query variants executed for this seed yet.</p>
      )}
    </div>
  );
}

function SeedRow({
  seed,
  onToggleActive,
}: {
  seed: SeedProfile;
  onToggleActive: (seed: SeedProfile) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [updating, setUpdating] = useState(false);

  const pBadge = priorityLabel(seed.priority);

  const handleAction = async () => {
    setUpdating(true);
    try {
      await onToggleActive(seed);
    } finally {
      setUpdating(false);
      setConfirming(false);
    }
  };

  return (
    <div className="tm-card overflow-hidden">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <span className="text-slate-400 shrink-0">
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
          <span className="font-mono text-sm font-semibold text-slate-900 truncate min-w-[160px]">
            {seed.seed_text}
          </span>
          <span
            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 ${
              CATEGORY_BADGE[seed.threat_category] ??
              "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {formatCategory(seed.threat_category)}
          </span>
          <span className="text-xs text-slate-500 hidden md:inline shrink-0">
            {formatEnumLabel(seed.intent_type)}
          </span>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${pBadge.cls}`}>
            {pBadge.label}
          </span>
          {seed.profile && (
            <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded hidden lg:inline shrink-0">
              {seed.profile}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {seed.alert_count != null && seed.alert_count > 0 && (
            <span className="text-[11px] font-mono text-navy-800 bg-navy-50 border border-navy-200 px-2 py-0.5 rounded-full">
              {seed.alert_count} alerts
            </span>
          )}

          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
              seed.is_active
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-slate-100 text-slate-500 border-slate-200"
            }`}
          >
            {seed.is_active ? "Active" : "Inactive"}
          </span>

          {seed.is_active ? (
            confirming ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleAction}
                  disabled={updating}
                  className="tm-btn-sm bg-red-600 hover:bg-red-700 border-red-700 text-white"
                >
                  {updating ? "..." : "Confirm"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="tm-btn-sm bg-white hover:bg-red-50 border-slate-300 hover:border-red-300 text-slate-600 hover:text-red-700"
              >
                Deactivate
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handleAction}
              disabled={updating}
              className="tm-btn-sm bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
            >
              <CheckCircle2 size={12} />
              {updating ? "Activating..." : "Activate"}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-4">
          <SeedPerformanceDetail seedId={seed.id} />
        </div>
      )}
    </div>
  );
}

export default function SeedPerformancePage() {
  const [seeds, setSeeds] = useState<SeedProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [page, setPage] = useState(1);

  const [form, setForm] = useState<SeedCreate>({
    seed_text: "",
    threat_category: "drugs",
    language_region: "en",
    intent_type: "buy_sell",
    priority: 2,
    created_source: "manual",
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSeeds({ limit: 500 });
      setSeeds(data);
    } catch {
      setError("Failed to fetch search seeds.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleActive = async (seed: SeedProfile) => {
    if (seed.is_active) {
      await deactivateSeed(seed.id);
    } else {
      await updateSeed(seed.id, { is_active: true });
    }
    setSeeds((prev) =>
      prev.map((s) => (s.id === seed.id ? { ...s, is_active: !seed.is_active } : s))
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.seed_text.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const created = await createSeed({ ...form, seed_text: form.seed_text.trim() });
      setSeeds((prev) => [created, ...prev]);
      setForm({ ...form, seed_text: "" });
      setShowForm(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to create seed.");
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seeds.filter((s) => {
      if (activeFilter === "true" && !s.is_active) return false;
      if (activeFilter === "false" && s.is_active) return false;
      if (categoryFilter && s.threat_category !== categoryFilter) return false;
      if (priorityFilter && String(s.priority) !== priorityFilter) return false;
      if (q && !`${s.seed_text} ${s.threat_category} ${s.profile ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [seeds, searchQuery, activeFilter, categoryFilter, priorityFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, activeFilter, categoryFilter, priorityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedSeeds = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const activeCount = seeds.filter((s) => s.is_active).length;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        section="Collection Operations"
        title="Search Seeds & Performance"
        description="Curate discovery terms, monitor per-variant channel yield, and reactivate or retire noisy queries."
        icon={Sparkles}
        actions={
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="tm-btn-primary text-xs"
          >
            <Plus size={14} />
            {showForm ? "Close Form" : "Add Search Seed"}
          </button>
        }
      />

      {/* Stats Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Total Catalogue</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{seeds.length}</div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Active Seeds</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
            {activeCount}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Inactive / Retired</div>
          <div className="text-xl font-bold text-slate-600 tabular-nums mt-0.5">
            {Math.max(0, seeds.length - activeCount)}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Filtered Matches</div>
          <div className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {filtered.length}
          </div>
        </div>
      </div>

      {/* Add Seed Form */}
      {showForm && (
        <form onSubmit={handleCreate} className="tm-card p-5 mb-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm text-slate-900">Create New Search Seed</h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Seed Keyword or Phrase
              </label>
              <input
                type="text"
                required
                value={form.seed_text}
                onChange={(e) => setForm({ ...form, seed_text: e.target.value })}
                placeholder="e.g. current account rent india"
                className="tm-input w-full text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <select
                value={form.threat_category}
                onChange={(e) => setForm({ ...form, threat_category: e.target.value })}
                className="tm-select w-full py-2"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                className="tm-select w-full py-2"
              >
                <option value={3}>P3 Critical</option>
                <option value={2}>P2 High</option>
                <option value={1}>P1 Normal</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Intent Type</label>
              <select
                value={form.intent_type}
                onChange={(e) => setForm({ ...form, intent_type: e.target.value })}
                className="tm-select w-full py-2"
              >
                {INTENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {formatEnumLabel(t)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Language / Region
              </label>
              <input
                type="text"
                value={form.language_region}
                onChange={(e) => setForm({ ...form, language_region: e.target.value })}
                className="tm-input w-full"
              />
            </div>

            <div className="flex items-end justify-end">
              <button
                type="submit"
                disabled={submitting || !form.seed_text.trim()}
                className="tm-btn-primary text-sm w-full md:w-auto"
              >
                {submitting ? "Saving..." : "Create Seed"}
              </button>
            </div>
          </div>

          {formError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}
        </form>
      )}

      {/* Filters */}
      <div className="tm-card p-4 mb-5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search seed phrase or category..."
            className="tm-input w-full pl-8 py-1.5 text-xs"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="tm-select text-xs py-1.5"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {formatCategory(c)}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="tm-select text-xs py-1.5"
        >
          <option value="">All Priorities</option>
          <option value="3">P3 Critical</option>
          <option value="2">P2 High</option>
          <option value="1">P1 Normal</option>
        </select>

        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as "" | "true" | "false")}
          className="tm-select text-xs py-1.5"
        >
          <option value="">All Statuses</option>
          <option value="true">Active Only</option>
          <option value="false">Inactive Only</option>
        </select>
      </div>

      {error && (
        <div className="mb-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="tm-card p-12 text-center text-sm text-slate-500">
          Loading search seed catalogue...
        </div>
      ) : pagedSeeds.length === 0 ? (
        <div className="tm-card p-14 text-center text-slate-500 text-sm">
          No seeds match your current filters.
        </div>
      ) : (
        <div className="space-y-2.5">
          {pagedSeeds.map((seed) => (
            <SeedRow key={seed.id} seed={seed} onToggleActive={handleToggleActive} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-5 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of{" "}
            {filtered.length} seeds
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="tm-btn-sm bg-white border-slate-300 text-slate-700"
            >
              <ChevronLeft size={13} /> Prev
            </button>
            <span className="px-2 font-mono text-slate-700">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="tm-btn-sm bg-white border-slate-300 text-slate-700"
            >
              Next <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
