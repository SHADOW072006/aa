import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ExternalLink,
  GitBranch,
  Loader2,
  Network,
  RefreshCw,
  ScanSearch,
  Search,
  X,
} from "lucide-react";
import { approvePivot, fetchPendingPivots, rejectPivot } from "../api/pivots";
import type { PivotCandidate } from "../api/pivots";
import ChannelDetailModal from "../components/ChannelDetailModal";
import PageHeader from "../components/PageHeader";
import { formatIdentType, formatRelativeTime, stripChannelPrefix } from "../utils/formatters";

interface ActionFormProps {
  mode: "approve" | "reject";
  onConfirm: (evaluatedBy: string, notes?: string) => Promise<void>;
  onCancel: () => void;
}

function ActionForm({ mode, onConfirm, onCancel }: ActionFormProps) {
  const [evaluatedBy, setEvaluatedBy] = useState("analyst");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm(evaluatedBy.trim() || "analyst", notes.trim() || undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 mt-2"
    >
      <input
        type="text"
        value={evaluatedBy}
        onChange={(e) => setEvaluatedBy(e.target.value)}
        placeholder="Analyst name"
        className="tm-input text-xs py-1 w-32"
        disabled={submitting}
      />
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Verification notes (optional)"
        className="tm-input text-xs py-1 flex-1 min-w-[160px]"
        disabled={submitting}
      />
      <button
        type="submit"
        disabled={submitting}
        className={`tm-btn-sm text-white ${
          mode === "approve"
            ? "bg-emerald-600 hover:bg-emerald-700 border-emerald-700"
            : "bg-red-600 hover:bg-red-700 border-red-700"
        }`}
      >
        {submitting ? (
          <Loader2 size={12} className="animate-spin" />
        ) : mode === "approve" ? (
          <Check size={12} />
        ) : (
          <X size={12} />
        )}
        {mode === "approve" ? "Confirm Approval" : "Confirm Rejection"}
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={submitting}
        className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
      >
        Cancel
      </button>
    </form>
  );
}

interface ActiveAction {
  id: number;
  mode: "approve" | "reject";
}

export default function PivotQueuePage() {
  const [pivots, setPivots] = useState<PivotCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<ActiveAction | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [inspectChannel, setInspectChannel] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPendingPivots({ limit: 100 });
      setPivots(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load pending pivots.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirm = async (
    id: number,
    mode: "approve" | "reject",
    evaluatedBy: string,
    notes?: string
  ) => {
    if (mode === "approve") {
      await approvePivot(id, { evaluated_by: evaluatedBy, notes });
    } else {
      await rejectPivot(id, { evaluated_by: evaluatedBy, notes });
    }
    setActiveAction(null);
    setPivots((prev) => prev.filter((p) => p.id !== id));
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pivots.filter((p) => {
      if (typeFilter && p.candidate_type !== typeFilter) return false;
      if (
        q &&
        !`${p.candidate_value} ${p.source_channel_username} ${p.candidate_type}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [pivots, searchQuery, typeFilter]);

  const distinctSources = new Set(pivots.map((p) => p.source_channel_username)).size;
  const distinctTypes = Array.from(new Set(pivots.map((p) => p.candidate_type)));

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        section="Collection Operations"
        title="Pivot Queue"
        description="Verify newly discovered channels, backup handles, and gateway links before promoting them into automated collection."
        icon={GitBranch}
        actions={
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="tm-btn-secondary text-xs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            Refresh Queue
          </button>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Pending Pivots</div>
          <div className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {pivots.length}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Origin Channels</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {distinctSources}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Filtered Candidates</div>
          <div className="text-xl font-bold text-slate-700 tabular-nums mt-0.5">
            {filtered.length}
          </div>
        </div>
      </div>

      {/* Filters */}
      {pivots.length > 0 && (
        <div className="tm-card p-4 mb-5 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidate or source @channel..."
              className="tm-input w-full pl-8 py-1.5 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="tm-select text-xs py-1.5"
          >
            <option value="">All Candidate Types</option>
            {distinctTypes.map((t) => (
              <option key={t} value={t}>
                {formatIdentType(t)}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <div className="mb-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {loading ? (
        <div className="tm-card p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 size={16} className="animate-spin text-navy-700" />
          <span>Loading pivot candidates...</span>
        </div>
      ) : pivots.length === 0 ? (
        <div className="tm-card p-12 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-navy-50 border border-navy-200 text-navy-700 flex items-center justify-center mx-auto">
            <GitBranch size={22} />
          </div>
          <div>
            <h2 className="font-semibold text-base text-slate-900">
              No pending pivot candidates
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              When scanners or entity graph expansion discover linked @handles or backup channels
              from flagged messages, they queue here for human analyst review.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link to="/scan" className="tm-btn-primary text-xs">
              <ScanSearch size={14} /> Open Channel Scanner
            </Link>
            <Link to="/graph" className="tm-btn-secondary text-xs">
              <Network size={14} /> Explore Entity Graph
            </Link>
          </div>
        </div>
      ) : (
        <div className="tm-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Candidate Target</th>
                  <th className="py-3 px-4">Origin Channel</th>
                  <th className="py-3 px-4">Discovered</th>
                  <th className="py-3 px-4 text-right">Review Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isOpen = activeAction?.id === p.id;
                  const cleanSrc = stripChannelPrefix(p.source_channel_username);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-[11px] font-semibold bg-navy-50 text-navy-800 border border-navy-200 px-2.5 py-0.5 rounded-full">
                          {formatIdentType(p.candidate_type)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900">
                        <div>{p.candidate_value}</div>
                        {isOpen && activeAction && (
                          <ActionForm
                            mode={activeAction.mode}
                            onConfirm={(by, notes) =>
                              handleConfirm(p.id, activeAction.mode, by, notes)
                            }
                            onCancel={() => setActiveAction(null)}
                          />
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectChannel(cleanSrc)}
                          className="font-mono text-xs text-navy-700 hover:underline inline-flex items-center gap-1"
                        >
                          @{cleanSrc}
                          <ExternalLink size={11} className="opacity-60" />
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(p.created_at)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveAction({ id: p.id, mode: "approve" })}
                            className="tm-btn-sm bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
                          >
                            <Check size={12} /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveAction({ id: p.id, mode: "reject" })}
                            className="tm-btn-sm bg-white hover:bg-red-50 border-slate-300 hover:border-red-300 text-slate-600 hover:text-red-700"
                          >
                            <X size={12} /> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {inspectChannel && (
        <ChannelDetailModal
          usernameOrId={inspectChannel}
          onClose={() => setInspectChannel(null)}
        />
      )}
    </div>
  );
}
