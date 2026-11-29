import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  FileDown,
  FolderOpen,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  addChannel,
  deleteChannel,
  downloadAuthenticatedPdf,
  fetchAlerts,
  fetchChannels,
  getChannelPdfUrl,
  pollChannelNow,
} from "../api/client";
import type { Alert, Channel } from "../api/client";
import ChannelDetailModal from "../components/ChannelDetailModal";
import PageHeader from "../components/PageHeader";
import {
  formatCategory,
  formatDateTime,
  formatRelativeTime,
  stripChannelPrefix,
} from "../utils/formatters";

interface ChannelMetrics {
  alertCount: number;
  highCount: number;
  maxScore: number;
  categories: string[];
  identifiersCount: number;
}

type ChannelTab = "all" | "flagged" | "active" | "clean";

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<ChannelTab>("all");
  const [adding, setAdding] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [chData, alData] = await Promise.all([
        fetchChannels(),
        fetchAlerts({ limit: 500 }).catch(() => [] as Alert[]),
      ]);
      setChannels(chData);
      setAlerts(alData);
    } catch {
      setError("Failed to fetch monitored channels.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const metricsByUsername = useMemo(() => {
    const map = new Map<string, ChannelMetrics>();
    const identSets = new Map<string, Set<string>>();
    const catSets = new Map<string, Set<string>>();

    for (const a of alerts) {
      const u = stripChannelPrefix(a.message?.channel_username ?? "").toLowerCase();
      if (!u) continue;
      const cur = map.get(u) ?? {
        alertCount: 0,
        highCount: 0,
        maxScore: 0,
        categories: [],
        identifiersCount: 0,
      };
      cur.alertCount += 1;
      if (a.risk_level === "HIGH") cur.highCount += 1;
      if (a.score > cur.maxScore) cur.maxScore = a.score;

      const cSet = catSets.get(u) ?? new Set<string>();
      for (const c of a.categories ?? []) cSet.add(c);
      catSets.set(u, cSet);

      const iSet = identSets.get(u) ?? new Set<string>();
      for (const id of a.message?.identifiers ?? []) iSet.add(`${id.type}:${id.normalised}`);
      identSets.set(u, iSet);

      cur.categories = Array.from(cSet);
      cur.identifiersCount = iSet.size;
      map.set(u, cur);
    }
    return map;
  }, [alerts]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = stripChannelPrefix(
      input.replace(/^https?:\/\/(t\.me|telegram\.me)\//i, "")
    );
    if (!cleaned) return;
    setAdding(true);
    setError(null);
    try {
      await addChannel(cleaned);
      setInput("");
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } };
      setError(e?.response?.data?.detail ?? "Failed to add channel.");
    } finally {
      setAdding(false);
    }
  };

  const handlePollNow = async (ch: Channel) => {
    setSyncingId(ch.id);
    setError(null);
    setSyncNotice(null);
    try {
      const res = await pollChannelNow(ch.id);
      setSyncNotice(
        `@${stripChannelPrefix(ch.username)}: checked incrementally from msg #${res.last_message_id} — ${res.new_messages_processed} new message${res.new_messages_processed === 1 ? "" : "s"} fetched. Next auto-run scheduled in 3 days.`
      );
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(e?.response?.data?.detail ?? e?.message ?? "Incremental check failed.");
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async (id: number, username: string) => {
    if (!window.confirm(`Remove @${username} from the watchlist?`)) return;
    await deleteChannel(id);
    setChannels((prev) => prev.filter((c) => c.id !== id));
  };

  const channelFlagTotal = (ch: Channel, m?: ChannelMetrics) =>
    Math.max(ch.total_flagged_count ?? 0, m?.alertCount ?? 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return channels.filter((c) => {
      const cleanU = stripChannelPrefix(c.username).toLowerCase();
      const m = metricsByUsername.get(cleanU);
      const totalFlags = Math.max(c.total_flagged_count ?? 0, m?.alertCount ?? 0);
      const cats = Array.from(new Set([...(c.top_categories ?? []), ...(m?.categories ?? [])]));
      if (filterTab === "flagged" && totalFlags === 0) return false;
      if (filterTab === "active" && !c.is_active) return false;
      if (filterTab === "clean" && totalFlags > 0) return false;
      if (q) {
        return (
          cleanU.includes(q) ||
          (c.title ?? "").toLowerCase().includes(q) ||
          cats.some((cat) => cat.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [channels, metricsByUsername, filterTab, search]);

  const flaggedTotal = channels.filter((c) =>
    channelFlagTotal(c, metricsByUsername.get(stripChannelPrefix(c.username).toLowerCase())) > 0
  ).length;
  const activeTotal = channels.filter((c) => c.is_active).length;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        section="Watchlist Management"
        title="Monitored Channels"
        description="Auto-runs every 3 days to fetch only new messages after the previous scan, merging new alerts with prior dossier findings."
        icon={Radio}
      />

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Total Watchlist</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {channels.length}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">3-Day Auto-Run Active</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
            {activeTotal}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">With Flagged Hits</div>
          <div className="text-xl font-bold text-red-700 tabular-nums mt-0.5">
            {flaggedTotal}
          </div>
        </div>
        <div className="tm-card px-4 py-3">
          <div className="tm-label">Unflagged</div>
          <div className="text-xl font-bold text-slate-600 tabular-nums mt-0.5">
            {Math.max(0, channels.length - flaggedTotal)}
          </div>
        </div>
      </div>

      {/* Add Channel + Filters */}
      <div className="tm-card p-5 mb-5 space-y-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Add public channel handle or invite link (e.g. @channel_name or t.me/channel_name)"
            className="tm-input flex-1 min-w-[260px] text-sm"
          />
          <button
            type="submit"
            disabled={adding || !input.trim()}
            className="tm-btn-primary text-sm px-4"
          >
            <Plus size={15} />
            {adding ? "Adding..." : "Track Channel"}
          </button>
        </form>

        {syncNotice && (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{syncNotice}</span>
          </div>
        )}

        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="inline-flex bg-slate-100 rounded-lg p-1 gap-1">
            {[
              { id: "all", label: `All (${channels.length})` },
              { id: "flagged", label: `Flagged (${flaggedTotal})` },
              { id: "active", label: `Active (${activeTotal})` },
              {
                id: "clean",
                label: `Clean (${Math.max(0, channels.length - flaggedTotal)})`,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id as ChannelTab)}
                className={`text-xs font-medium px-3 py-1 rounded-md transition-colors ${
                  filterTab === t.id
                    ? "bg-white text-navy-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search @username, title, category..."
              className="tm-input w-full pl-8 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Channel List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="tm-card p-5 animate-pulse flex justify-between">
              <div className="h-5 bg-slate-200 rounded w-1/3" />
              <div className="h-5 bg-slate-200 rounded w-1/4" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="tm-card text-center py-16 px-4">
          <p className="text-base font-semibold text-slate-700">No channels match your view</p>
          <p className="text-sm text-slate-500 mt-1">
            Add a channel handle above or promote discovered channels from Channel Scanner.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ch) => {
            const cleanU = stripChannelPrefix(ch.username);
            const m = metricsByUsername.get(cleanU.toLowerCase());
            const cleanTitle = ch.title?.trim() ?? "";
            const showDistinctTitle =
              cleanTitle.length > 0 &&
              stripChannelPrefix(cleanTitle).toLowerCase() !== cleanU.toLowerCase();

            const totalFlags = channelFlagTotal(ch, m);
            const scanFlags = ch.scan_flagged_count ?? 0;
            const newFlags = ch.live_alert_count ?? 0;
            const effRisk =
              ch.risk_level === "HIGH" || (m?.highCount ?? 0) > 0
                ? "HIGH"
                : ch.risk_level === "MEDIUM" || totalFlags > 0
                ? "MEDIUM"
                : "LOW";
            const mergedCats = Array.from(
              new Set([...(ch.top_categories ?? []), ...(m?.categories ?? [])])
            );
            const intervalDays = ch.poll_interval_days ?? 3;

            return (
              <div
                key={ch.id}
                className="tm-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-navy-900 text-white font-bold flex items-center justify-center shrink-0">
                    {cleanU.charAt(0).toUpperCase() || "C"}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedChannel(cleanU)}
                        className="font-mono text-sm font-bold text-navy-900 hover:text-navy-700 hover:underline truncate"
                      >
                        @{cleanU}
                      </button>

                      {showDistinctTitle && (
                        <span className="text-xs font-medium text-slate-600 truncate max-w-[240px]">
                          {cleanTitle}
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          ch.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        <CalendarClock size={10} />
                        {ch.is_active ? `Every ${intervalDays}d` : "Paused"}
                      </span>

                      {totalFlags > 0 ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            effRisk === "HIGH"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          <ShieldAlert size={10} />
                          {totalFlags} Flag{totalFlags !== 1 ? "s" : ""}
                          {scanFlags > 0 && newFlags > 0 && ` (${scanFlags} scan + ${newFlags} new)`}
                          {m && m.maxScore > 0 ? ` · ${Math.round(m.maxScore * 100)}% max` : ""}
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full">
                          0 Flags
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                      <span>Last run: {formatRelativeTime(ch.last_fetched_at)}</span>
                      {ch.next_poll_at && (
                        <span title={`Scheduled: ${formatDateTime(ch.next_poll_at)}`}>
                          Next auto-run: {formatDateTime(ch.next_poll_at)}
                        </span>
                      )}
                      {(ch.last_message_id ?? 0) > 0 && (
                        <span className="font-mono text-[11px] text-slate-400">
                          Watermark #{ch.last_message_id}
                        </span>
                      )}
                      {(ch.new_messages_count ?? 0) > 0 && (
                        <span className="font-medium text-emerald-700">
                          +{ch.new_messages_count} new msg{ch.new_messages_count === 1 ? "" : "s"}
                        </span>
                      )}
                      {m && m.identifiersCount > 0 && (
                        <span>{m.identifiersCount} extracted contacts</span>
                      )}
                    </div>

                    {mergedCats.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {mergedCats.slice(0, 4).map((cat) => (
                          <span
                            key={cat}
                            className="text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full"
                          >
                            {formatCategory(cat)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handlePollNow(ch)}
                    disabled={syncingId === ch.id || !ch.is_active}
                    className="tm-btn-sm bg-white hover:bg-navy-50 border-slate-300 hover:border-navy-300 text-navy-800"
                    title="Fetch only new messages posted since the last scan and reschedule +3 days"
                  >
                    <RefreshCw size={12} className={syncingId === ch.id ? "animate-spin" : ""} />
                    {syncingId === ch.id ? "Syncing..." : "Check New"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedChannel(cleanU)}
                    className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                  >
                    <FolderOpen size={13} />
                    Inspect Dossier
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadAuthenticatedPdf(
                        getChannelPdfUrl(cleanU),
                        `telemonitor_${cleanU}_dossier.pdf`
                      )
                    }
                    className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                    title="Export Channel PDF Dossier"
                  >
                    <FileDown size={13} />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ch.id, cleanU)}
                    className="tm-btn-sm bg-white hover:bg-red-50 border-slate-300 hover:border-red-300 text-slate-500 hover:text-red-700"
                    title="Untrack channel"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedChannel && (
        <ChannelDetailModal
          usernameOrId={selectedChannel}
          onClose={() => setSelectedChannel(null)}
          onWatchStatusChange={load}
        />
      )}
    </div>
  );
}
