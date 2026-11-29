import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, Layers, Radio, Search, ShieldAlert } from "lucide-react";
import type { Channel } from "../api/client";
import { formatCategory, formatRelativeTime } from "../utils/formatters";

interface ContactSummary {
  type: string;
  value: string;
  key: string;
  channels: Set<string>;
  count: number;
  high: number;
}

interface ThreatSurfaceCardProps {
  channels: Channel[];
  topCategories: Array<{ category: string; count: number }>;
  contacts: ContactSummary[];
  onInspectChannel: (username: string) => void;
  onSelectCategory: (category: string) => void;
  onSelectContact: (query: string) => void;
}

const RISK_RANK: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

const RISK_PILL: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
};

const CONTACT_BADGE: Record<string, string> = {
  upi: "bg-purple-50 text-purple-700 border-purple-200",
  phone: "bg-sky-50 text-sky-700 border-sky-200",
  handle: "bg-indigo-50 text-indigo-700 border-indigo-200",
  wallet_usdt: "bg-amber-50 text-amber-800 border-amber-200",
  wallet_btc: "bg-amber-50 text-amber-800 border-amber-200",
  wallet_eth: "bg-amber-50 text-amber-800 border-amber-200",
  bank_account: "bg-red-50 text-red-700 border-red-200",
};

function parseUtcDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const norm = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const dt = new Date(norm);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export default function ThreatSurfaceCard({
  channels,
  topCategories,
  contacts,
  onInspectChannel,
  onSelectCategory,
  onSelectContact,
}: ThreatSurfaceCardProps) {
  const [tab, setTab] = useState<"watchlist" | "threats">("watchlist");

  const activeWatchlist = useMemo(() => {
    return [...channels]
      .filter((c) => c.is_active)
      .sort((a, b) => {
        const flagDiff = (b.total_flagged_count ?? 0) - (a.total_flagged_count ?? 0);
        if (flagDiff !== 0) return flagDiff;
        const riskDiff = (RISK_RANK[b.risk_level ?? "LOW"] ?? 1) - (RISK_RANK[a.risk_level ?? "LOW"] ?? 1);
        if (riskDiff !== 0) return riskDiff;
        const msgDiff = (b.messages_scanned ?? 0) - (a.messages_scanned ?? 0);
        if (msgDiff !== 0) return msgDiff;
        return (b.last_message_id ?? 0) - (a.last_message_id ?? 0);
      });
  }, [channels]);

  const mergedCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of topCategories) {
      if (item.category) counts.set(item.category, (counts.get(item.category) ?? 0) + item.count);
    }
    for (const ch of channels) {
      for (const cat of ch.top_categories ?? []) {
        if (cat && !counts.has(cat)) counts.set(cat, Math.max(1, ch.total_flagged_count ?? 1));
      }
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }, [topCategories, channels]);

  const maxCatCount = Math.max(1, ...mergedCategories.map((c) => c.count));
  const watchlistFlaggedTotal = activeWatchlist.reduce(
    (sum, c) => sum + (c.total_flagged_count ?? 0),
    0
  );
  const pollIntervalDays = activeWatchlist[0]?.poll_interval_days ?? 3;

  return (
    <div className="tm-card p-5 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Radio size={16} className="text-navy-800 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900 truncate">
            Watchlist &amp; Threat Surface
          </h2>
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab("watchlist")}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
              tab === "watchlist"
                ? "bg-navy-800 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Watchlist
          </button>
          <button
            type="button"
            onClick={() => setTab("threats")}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
              tab === "threats"
                ? "bg-navy-800 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Threats
          </button>
        </div>
      </div>

      {/* Live summary strip */}
      <div className="grid grid-cols-3 gap-2 mb-3.5">
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Monitored
          </p>
          <p className="text-base font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
            {activeWatchlist.length}
            <span className="text-[11px] font-medium text-slate-500 ml-1">
              · {pollIntervalDays}d sync
            </span>
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Watchlist Hits
          </p>
          <p className="text-base font-bold text-red-700 tabular-nums leading-tight mt-0.5">
            {watchlistFlaggedTotal}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {tab === "watchlist" ? "Entities" : "Categories"}
          </p>
          <p className="text-base font-bold text-navy-800 tabular-nums leading-tight mt-0.5">
            {tab === "watchlist" ? contacts.length : mergedCategories.length}
          </p>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 flex flex-col justify-between min-h-0">
        {tab === "watchlist" ? (
          activeWatchlist.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3">
              <p className="text-xs text-slate-500 mb-3">
                No channels in the Watchlist yet. Add channels from Scan or Watchlist to monitor on
                a 3-day cycle.
              </p>
              <Link to="/scan" className="tm-btn-secondary text-xs">
                Open Discovery Scanner <ArrowRight size={12} />
              </Link>
            </div>
          ) : (
            <div className="space-y-1.5">
              {activeWatchlist.slice(0, 5).map((ch) => {
                const risk = ch.risk_level ?? "LOW";
                const flagged = ch.total_flagged_count ?? 0;
                const newMsgs = ch.new_messages_count ?? 0;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onInspectChannel(ch.username)}
                    className="w-full text-left flex items-center justify-between gap-2.5 rounded-lg border border-slate-200/90 hover:border-navy-300 hover:bg-slate-50/90 px-3 py-2 transition-colors group"
                    title="Inspect Watchlist channel dossier"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                          RISK_PILL[risk] ?? RISK_PILL.LOW
                        }`}
                      >
                        {risk}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold text-slate-900 group-hover:text-navy-800 truncate">
                          @{ch.username}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {ch.messages_scanned ?? 0} msgs
                          {newMsgs > 0 ? ` · +${newMsgs} new` : ""}
                          {flagged > 0 ? ` · ${flagged} flagged` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-1 text-[11px] text-slate-500">
                      <Clock size={11} className="text-slate-400" />
                      {(() => {
                        const nextDt = parseUtcDate(ch.next_poll_at);
                        if (!nextDt) return <span>Due</span>;
                        return (
                          <span title={nextDt.toLocaleString()}>
                            {nextDt.getTime() <= Date.now()
                              ? "Due"
                              : formatRelativeTime(nextDt, true)}
                          </span>
                        );
                      })()}
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-3">
            {mergedCategories.length === 0 && contacts.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-6 px-3">
                <ShieldAlert size={20} className="text-slate-300 mb-2" />
                <p className="text-xs text-slate-500 mb-3">
                  No flagged threat categories or extracted contact nodes yet. Run a keyword or
                  channel scan to populate threat intelligence.
                </p>
                <Link to="/scan" className="tm-btn-secondary text-xs">
                  Launch Scan <ArrowRight size={12} />
                </Link>
              </div>
            ) : (
              <>
                {mergedCategories.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <Layers size={11} /> Top Threat Categories
                    </div>
                    {mergedCategories.slice(0, 4).map((c) => {
                      const widthPct = Math.max(8, Math.round((c.count / maxCatCount) * 100));
                      return (
                        <button
                          key={c.category}
                          type="button"
                          onClick={() => onSelectCategory(c.category)}
                          className="w-full text-left group"
                        >
                          <div className="flex items-center justify-between text-xs mb-0.5">
                            <span className="font-medium text-slate-700 group-hover:text-navy-800 truncate">
                              {formatCategory(c.category)}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {c.count}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-navy-700 group-hover:bg-navy-800 transition-all"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {contacts.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <Search size={11} /> Top Contact Nodes
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {contacts.slice(0, 5).map((ct) => (
                        <button
                          key={`${ct.type}:${ct.key}`}
                          type="button"
                          onClick={() => onSelectContact(ct.key)}
                          className={`inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md border hover:opacity-85 transition-opacity ${
                            CONTACT_BADGE[ct.type] ?? "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title={`${ct.type} · seen in ${ct.channels.size} channel(s)`}
                        >
                          <span className="truncate max-w-[130px]">{ct.value}</span>
                          {ct.channels.size > 1 && (
                            <span className="font-sans font-bold text-[10px]">
                              ({ct.channels.size}ch)
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-500 truncate">
            {tab === "watchlist"
              ? activeWatchlist.length > 5
                ? `Showing top 5 of ${activeWatchlist.length} channels`
                : `Auto-runs every ${pollIntervalDays} days (incremental)`
              : "Click a category or handle to filter"}
          </span>
          <Link
            to={tab === "watchlist" ? "/channels" : "/alerts"}
            className="font-medium text-navy-700 hover:text-navy-900 inline-flex items-center gap-1 shrink-0"
          >
            {tab === "watchlist" ? "Manage Watchlist" : "Inspect Alerts"}{" "}
            <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}
