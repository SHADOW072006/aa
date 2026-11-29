import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Download,
  ExternalLink,
  Hash,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  downloadAuthenticatedPdf,
  fetchAlerts,
  getIdentifierSearchPdfUrl,
  searchIdentifier,
} from "../api/client";
import type { Alert } from "../api/client";
import ChannelDetailModal from "../components/ChannelDetailModal";
import HighlightedText from "../components/HighlightedText";
import PageHeader from "../components/PageHeader";
import {
  formatCategory,
  formatDateTime,
  formatIdentType,
  formatProvenance,
  formatSource,
  stripChannelPrefix,
} from "../utils/formatters";

interface SearchResult {
  identifier: { type: string; value: string; normalised: string };
  linked_identifiers: Array<{ type: string; value: string; normalised: string }>;
  message: {
    id: number;
    text: string | null;
    created_at: string;
    channel: string | null;
    channel_title: string | null;
    source: string;
    provenance_status?: string | null;
    evidence_hash?: string | null;
  };
  alert: { risk_level: string | null; score: number | null; categories: string[] } | null;
}

interface SearchResponse {
  query: string;
  count: number;
  results: SearchResult[];
}

interface SuggestedIdent {
  type: string;
  value: string;
  channels: number;
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";

  const [query, setQuery] = useState(initialQ);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestedIdents, setSuggestedIdents] = useState<SuggestedIdent[]>([]);
  const [inspectChannel, setInspectChannel] = useState<string | null>(null);

  const runSearch = useCallback(async (q: string) => {
    const clean = q.trim();
    if (clean.length < 3) {
      setError("Enter at least 3 characters (phone, UPI ID, @handle, wallet address, or domain).");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await searchIdentifier(clean);
      setResults(data);
    } catch {
      setError("Search request failed. Check that the TeleMonitor backend is running.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Load real shared / active identifiers from alerts for one-click Quick Lookup
  useEffect(() => {
    let cancelled = false;
    fetchAlerts({ limit: 150 })
      .then((alerts: Alert[]) => {
        if (cancelled) return;
        const map = new Map<string, { type: string; value: string; channels: Set<string> }>();
        for (const a of alerts) {
          for (const id of a.message?.identifiers ?? []) {
            const key = `${id.type}:${id.normalised || id.value}`;
            const cur = map.get(key) ?? {
              type: id.type,
              value: id.value,
              channels: new Set<string>(),
            };
            if (a.message.channel_username) cur.channels.add(a.message.channel_username);
            map.set(key, cur);
          }
        }
        const sorted = Array.from(map.values())
          .sort((a, b) => b.channels.size - a.channels.size)
          .slice(0, 10)
          .map((item) => ({
            type: item.type,
            value: item.value,
            channels: item.channels.size,
          }));
        setSuggestedIdents(sorted);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync URL query param
  useEffect(() => {
    const urlQ = searchParams.get("q") ?? "";
    setQuery(urlQ);
    if (urlQ.trim().length >= 3) {
      void runSearch(urlQ);
    } else if (!urlQ) {
      setResults(null);
    }
  }, [searchParams, runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (clean.length < 3) {
      setError("Enter at least 3 characters to query identifiers.");
      return;
    }
    setSearchParams({ q: clean });
  };

  const triggerPreset = (val: string) => {
    setQuery(val);
    setSearchParams({ q: val });
  };

  const handleExportPdf = async () => {
    if (!results) return;
    setDownloadingPdf(true);
    try {
      const safe = results.query.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "identifier";
      await downloadAuthenticatedPdf(
        getIdentifierSearchPdfUrl(results.query),
        `telemonitor_identifier_${safe}.pdf`
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const groupedSummary = useMemo(() => {
    if (!results) return { uniqueChannels: 0, highAlerts: 0 };
    const ch = new Set(results.results.map((r) => r.message.channel).filter(Boolean));
    const hi = results.results.filter((r) => r.alert?.risk_level === "HIGH").length;
    return { uniqueChannels: ch.size, highAlerts: hi };
  }, [results]);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        section="Entity Intelligence"
        title="Identifier Search"
        description="Trace phone numbers, UPI VPAs, Telegram handles, crypto wallets, and URLs across all ingested intelligence."
        icon={Search}
      />

      {/* Search Card */}
      <div className="tm-card p-5 mb-6 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[260px]">
            <Search size={16} className="absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter phone number, UPI ID (e.g. name@oksbi), @handle, USDT wallet, or domain..."
              className="tm-input w-full pl-10 pr-9 py-2.5 text-sm font-mono"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSearchParams({});
                  setResults(null);
                  setError(null);
                }}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                aria-label="Clear search query"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="tm-btn-primary px-6 py-2.5"
          >
            {loading ? "Searching..." : "Trace Identifier"}
          </button>
        </form>

        {/* Quick Lookup populated from live ingested alerts */}
        <div>
          <p className="tm-label mb-2 flex items-center gap-1.5">
            <Sparkles size={12} className="text-navy-700" />
            Quick Lookup from Active Intelligence
          </p>
          {suggestedIdents.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {suggestedIdents.map((item) => (
                <button
                  key={`${item.type}-${item.value}`}
                  type="button"
                  onClick={() => triggerPreset(item.value)}
                  className="inline-flex items-center gap-1.5 text-xs bg-slate-50 hover:bg-navy-50 border border-slate-200 hover:border-navy-300 text-slate-700 hover:text-navy-900 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <span className="text-[10px] font-semibold uppercase text-slate-500">
                    {formatIdentType(item.type)}
                  </span>
                  <span className="font-mono font-medium">{item.value}</span>
                  {item.channels > 1 && (
                    <span className="text-[10px] bg-navy-100 text-navy-800 px-1.5 rounded-full font-semibold">
                      {item.channels} ch
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              No extracted identifiers indexed yet. Run a scan or import a dataset to populate
              quick lookups.
            </p>
          )}
        </div>

        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}
      </div>

      {/* Results */}
      {results && (
        <div className="space-y-4">
          <div className="tm-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-slate-600">
                <strong className="text-slate-900 tabular-nums">{results.count}</strong>{" "}
                intercept{results.count !== 1 ? "s" : ""} matching{" "}
                <span className="font-mono font-semibold text-navy-900 bg-navy-50 border border-navy-200 px-2 py-0.5 rounded">
                  {results.query}
                </span>
              </span>
              {results.count > 0 && (
                <span className="text-xs text-slate-500">
                  across {groupedSummary.uniqueChannels} channel
                  {groupedSummary.uniqueChannels !== 1 ? "s" : ""} · {groupedSummary.highAlerts} high
                  risk
                </span>
              )}
            </div>

            {results.count > 0 && (
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={downloadingPdf}
                className="tm-btn-secondary text-xs"
              >
                <Download size={13} />
                {downloadingPdf ? "Exporting PDF..." : "Export PDF Dossier"}
              </button>
            )}
          </div>

          {results.count === 0 ? (
            <div className="tm-card text-center py-14 px-4">
              <p className="text-sm font-medium text-slate-700">
                No intercepts matched "{results.query}"
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try searching a partial phone number, UPI handle, or wallet prefix.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.results.map((r, i) => {
                const prov = formatProvenance(r.message.provenance_status);
                const chName = r.message.channel ? stripChannelPrefix(r.message.channel) : null;
                return (
                  <div
                    key={`${r.message.id}-${i}`}
                    className={`tm-card p-5 space-y-3 border-l-4 ${
                      r.alert?.risk_level === "HIGH"
                        ? "border-l-red-600"
                        : r.alert?.risk_level === "MEDIUM"
                        ? "border-l-amber-500"
                        : "border-l-navy-600"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {r.alert?.risk_level && (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                              r.alert.risk_level === "HIGH"
                                ? "bg-red-50 text-red-700 border-red-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            <ShieldAlert size={11} />
                            {r.alert.risk_level}
                            {r.alert.score != null && ` · ${Math.round(r.alert.score * 100)}%`}
                          </span>
                        )}

                        <span className="text-[11px] font-mono font-semibold bg-navy-50 text-navy-900 border border-navy-200 px-2.5 py-0.5 rounded-md">
                          {formatIdentType(r.identifier.type)}: {r.identifier.value}
                        </span>

                        {chName && (
                          <button
                            type="button"
                            onClick={() => setInspectChannel(chName)}
                            className="font-mono text-xs font-semibold text-navy-800 hover:underline inline-flex items-center gap-1"
                          >
                            @{chName}
                            <ExternalLink size={11} className="opacity-60" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span>{formatSource(r.message.source)}</span>
                        <span>·</span>
                        <span>{formatDateTime(r.message.created_at)}</span>
                      </div>
                    </div>

                    {r.alert?.categories && r.alert.categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {r.alert.categories.map((cat) => (
                          <span
                            key={cat}
                            className="text-[11px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full font-medium"
                          >
                            {formatCategory(cat)}
                          </span>
                        ))}
                      </div>
                    )}

                    {r.message.text && (
                      <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3.5 whitespace-pre-wrap leading-relaxed">
                        <HighlightedText text={r.message.text} terms={[results.query]} />
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.linked_identifiers.length > 0 && (
                          <>
                            <span className="text-slate-500 font-medium mr-1">
                              Co-occurring identifiers:
                            </span>
                            {r.linked_identifiers.map((lid, idx) => (
                              <button
                                key={`${lid.type}-${lid.value}-${idx}`}
                                type="button"
                                onClick={() => triggerPreset(lid.value)}
                                className="font-mono text-[11px] bg-white hover:bg-navy-50 border border-slate-200 hover:border-navy-300 text-slate-800 px-2 py-0.5 rounded-md transition-colors"
                              >
                                {formatIdentType(lid.type)}: {lid.value}
                              </button>
                            ))}
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        {r.message.provenance_status && (
                          <span className="bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            {prov.label}
                          </span>
                        )}
                        {r.message.evidence_hash && (
                          <span
                            className="font-mono inline-flex items-center gap-1"
                            title={r.message.evidence_hash}
                          >
                            <Hash size={10} />
                            {r.message.evidence_hash.slice(0, 12)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
