import { useState, useEffect, useMemo } from "react";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core } from "cytoscape";
import {
  Activity,
  AtSign,
  Check,
  Coins,
  Copy,
  CreditCard,
  Eye,
  FileDown,
  Fingerprint,
  Forward,
  Globe,
  Link2,
  Maximize2,
  Network,
  Phone,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  addChannel,
  deleteChannel,
  downloadAuthenticatedPdf,
  expandChannelNetwork,
  fetchChannelDetails,
  fetchChannelNetwork,
  fetchChannels,
  getChannelChainPdfUrl,
  getChannelHealth,
  getChannelPdfUrl,
} from "../api/client";
import type {
  ChannelDetails,
  ChannelHealth,
  ChannelNetworkData,
  NetworkExpandResult,
} from "../api/client";
import {
  formatCategory,
  formatDateTime,
  formatEnumLabel,
  formatIdentType,
  formatProvenance,
  formatRelativeTime,
  stripChannelPrefix,
} from "../utils/formatters";
import {
  CY_FOCUS_STYLES,
  applyNodeFocusDimming,
  bindSafeCyViewport,
  fitCySafely,
  zoomCyCentered,
} from "../utils/cyViewport";
import HighlightedText from "./HighlightedText";
import RiskBreakdownCard from "./RiskBreakdownCard";
import ScoreBreakdownPanel, { type ScoreBreakdownData } from "./ScoreBreakdownPanel";

interface Props {
  usernameOrId: string;
  onClose: () => void;
  onWatchStatusChange?: () => void;
}

const CY_MODAL_STYLESHEET = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      color: "#1e293b",
      "font-size": "10px",
      "font-family": "'IBM Plex Mono', monospace",
      "font-weight": 500,
      "text-valign": "bottom",
      "text-margin-y": "5px",
      "text-background-color": "#ffffff",
      "text-background-opacity": 0.9,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
      width: 24,
      height: 24,
      "border-width": 2,
      "border-color": "#ffffff",
    },
  },
  {
    selector: 'node[type = "channel"]',
    style: {
      "background-color": "#be185d",
      width: 30,
      height: 30,
    },
  },
  {
    selector: "node[?is_root]",
    style: {
      "background-color": "#16325b",
      width: 40,
      height: 40,
      "border-width": 3,
      "border-color": "#f59e0b",
      "font-weight": 700,
    },
  },
  {
    selector: 'node[type = "handle"]',
    style: {
      "background-color": "#6d28d9",
    },
  },
  {
    selector: 'node[type = "upi"]',
    style: {
      "background-color": "#ea580c",
    },
  },
  {
    selector: 'node[type = "phone"]',
    style: {
      "background-color": "#dc2626",
    },
  },
  {
    selector: 'node[type ^= "wallet"]',
    style: {
      "background-color": "#0284c7",
    },
  },
  {
    selector: "edge",
    style: {
      width: 1.75,
      "line-color": "#cbd5e1",
      "target-arrow-color": "#94a3b8",
      "target-arrow-shape": "triangle",
      "curve-style": "bezier",
    },
  },
  {
    selector: "node:selected",
    style: {
      "border-width": 3,
      "border-color": "#0f172a",
    },
  },
  ...CY_FOCUS_STYLES,
];

function uniqueClean(values: Array<string | null | undefined>, exclude?: string): string[] {
  const out = new Set<string>();
  const ex = exclude ? stripChannelPrefix(exclude).toLowerCase() : "";
  for (const raw of values) {
    if (!raw) continue;
    const cleaned = stripChannelPrefix(String(raw));
    if (!cleaned) continue;
    if (ex && cleaned.toLowerCase() === ex) continue;
    out.add(cleaned);
  }
  return Array.from(out);
}

export default function ChannelDetailModal({
  usernameOrId,
  onClose,
  onWatchStatusChange,
}: Props) {
  const [target, setTarget] = useState(usernameOrId);
  const [activeTab, setActiveTab] = useState<"dossier" | "network" | "evidence" | "score">(
    "dossier"
  );
  const [details, setDetails] = useState<ChannelDetails | null>(null);
  const [network, setNetwork] = useState<ChannelNetworkData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [watchedChannelId, setWatchedChannelId] = useState<number | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState<"dossier" | "chain" | null>(null);
  const [selectedGraphNode, setSelectedGraphNode] = useState<Record<string, unknown> | null>(null);
  const [cyRef, setCyRef] = useState<Core | null>(null);
  const [expandResult, setExpandResult] = useState<NetworkExpandResult | null>(null);
  const [expanding, setExpanding] = useState(false);
  const [channelScore, setChannelScore] = useState<ScoreBreakdownData | null>(null);
  const [health, setHealth] = useState<ChannelHealth | null>(null);
  const [scoreLoading, setScoreLoading] = useState(false);

  useEffect(() => {
    setTarget(usernameOrId);
    setSelectedGraphNode(null);
  }, [usernameOrId]);

  useEffect(() => {
    const focusedId = selectedGraphNode?.id ? String(selectedGraphNode.id) : null;
    applyNodeFocusDimming(cyRef, focusedId);
  }, [cyRef, selectedGraphNode, network]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setChannelScore(null);
      setHealth(null);
      setSelectedGraphNode(null);
      setExpandResult(null);
      try {
        const [d, n] = await Promise.all([
          fetchChannelDetails(target),
          fetchChannelNetwork(target).catch(() => null),
        ]);
        if (cancelled) return;
        setDetails(d);
        setNetwork(n);
        setWatching(Boolean(d.is_monitored));
        setWatchedChannelId(d.channel_id ?? null);
      } catch (err: unknown) {
        if (!cancelled) {
          const e = err as { response?: { data?: { detail?: string } }; message?: string };
          setError(
            e?.response?.data?.detail ?? e?.message ?? "Failed to load channel intelligence profile."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [target]);

  const handleCopy = (val: string, key: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleToggleWatch = async () => {
    if (!details) return;
    setWatchLoading(true);
    try {
      if (watching) {
        let idToDelete = watchedChannelId ?? details.channel_id;
        if (!idToDelete) {
          const all = await fetchChannels();
          const match = all.find(
            (c) => c.username.toLowerCase() === details.username.toLowerCase()
          );
          idToDelete = match?.id ?? null;
        }
        if (idToDelete) {
          await deleteChannel(idToDelete);
          setWatching(false);
          setWatchedChannelId(null);
          onWatchStatusChange?.();
        }
      } else {
        const created = await addChannel(details.username);
        setWatching(true);
        setWatchedChannelId(created.id);
        onWatchStatusChange?.();
      }
    } catch (err) {
      console.error("Failed to update watchlist state:", err);
    } finally {
      setWatchLoading(false);
    }
  };

  const handleDownloadPdf = async (kind: "dossier" | "chain") => {
    const id = details?.username ?? target;
    setPdfDownloading(kind);
    try {
      const url = kind === "chain" ? getChannelChainPdfUrl(id) : getChannelPdfUrl(id);
      const filename =
        kind === "chain"
          ? `telemonitor_${id}_chain_of_custody.pdf`
          : `telemonitor_${id}_dossier.pdf`;
      await downloadAuthenticatedPdf(url, filename);
    } finally {
      setPdfDownloading(null);
    }
  };

  const handleSelectScoreTab = async () => {
    setActiveTab("score");
    if (!details || channelScore !== null) return;

    const sc = details.score_components;
    if (sc && typeof sc.composite_score === "number") {
      setChannelScore({
        composite_score: sc.composite_score,
        max_message_score: sc.max_message_score ?? details.avg_score,
        high_confidence_message_count: sc.high_confidence_message_count ?? details.high_count,
        distinct_incident_count: sc.distinct_incident_count ?? details.top_categories.length,
        recency_weight: sc.recency_weight ?? 1.0,
        identifier_density: sc.identifier_density ?? 0,
        valid_pivot_count: sc.valid_pivot_count ?? 0,
        analyst_confirmation_signal: sc.analyst_confirmation_signal ?? 0,
      });
    }

    if (details.channel_id != null) {
      setScoreLoading(true);
      try {
        const h = await getChannelHealth(details.channel_id);
        setHealth(h);
        if (!sc || typeof sc.composite_score !== "number") {
          const density =
            details.messages_scanned > 0
              ? Math.min(1, details.top_identifiers.length / details.messages_scanned)
              : 0;
          setChannelScore({
            composite_score: details.avg_score,
            max_message_score: details.avg_score,
            high_confidence_message_count: details.high_count,
            distinct_incident_count: details.top_categories.length,
            recency_weight: h.error_state ? 0.5 : 1.0,
            identifier_density: density,
            valid_pivot_count: details.connected_nodes?.channels?.length ?? 0,
            analyst_confirmation_signal: details.is_scam ? 1.0 : 0.0,
            scored_at: h.last_poll_attempted_at ?? undefined,
          });
        }
      } catch {
        if (!sc || typeof sc.composite_score !== "number") {
          const density =
            details.messages_scanned > 0
              ? Math.min(1, details.top_identifiers.length / details.messages_scanned)
              : 0;
          setChannelScore({
            composite_score: details.avg_score,
            max_message_score: details.avg_score,
            high_confidence_message_count: details.high_count,
            distinct_incident_count: details.top_categories.length,
            recency_weight: 1.0,
            identifier_density: density,
            valid_pivot_count: details.connected_nodes?.channels?.length ?? 0,
            analyst_confirmation_signal: details.is_scam ? 1.0 : 0.0,
          });
        }
      } finally {
        setScoreLoading(false);
      }
    } else if (!sc || typeof sc.composite_score !== "number") {
      const density =
        details.messages_scanned > 0
          ? Math.min(1, details.top_identifiers.length / details.messages_scanned)
          : 0;
      setChannelScore({
        composite_score: details.avg_score,
        max_message_score: details.avg_score,
        high_confidence_message_count: details.high_count,
        distinct_incident_count: details.top_categories.length,
        recency_weight: 1.0,
        identifier_density: density,
        valid_pivot_count: details.connected_nodes?.channels?.length ?? 0,
        analyst_confirmation_signal: details.is_scam ? 1.0 : 0.0,
      });
    }
  };

  // Derive accurate connected categories from BOTH `network.categories` and `network.elements`
  // so `Linked Channels` never displays 0 when channel nodes exist in the graph.
  const connectionLists = useMemo(() => {
    const elemNodes = (network?.elements ?? [])
      .map((el) => el.data as Record<string, unknown>)
      .filter((d) => d && !d.source);

    const nodeChannels = elemNodes
      .filter((d) => d.type === "channel" && !d.is_root)
      .map((d) => String(d.label ?? d.id ?? ""));
    const nodeHandles = elemNodes
      .filter((d) => d.type === "handle")
      .map((d) => String(d.label ?? d.id ?? ""));
    const nodeUpis = elemNodes
      .filter((d) => d.type === "upi")
      .map((d) => String(d.label ?? d.id ?? ""));
    const nodePhones = elemNodes
      .filter((d) => d.type === "phone")
      .map((d) => String(d.label ?? d.id ?? ""));
    const nodeWallets = elemNodes
      .filter((d) => String(d.type ?? "").startsWith("wallet"))
      .map((d) => String(d.label ?? d.id ?? ""));

    const rootUser = details?.username ?? network?.root_username ?? target;

    return {
      channels: uniqueClean(
        [
          ...(network?.categories?.channels ?? []),
          ...(details?.connected_nodes?.channels ?? []),
          ...nodeChannels,
        ],
        rootUser
      ),
      handles: uniqueClean([
        ...(network?.categories?.handles ?? []),
        ...(details?.connected_nodes?.handles ?? []),
        ...nodeHandles,
      ]),
      upis: uniqueClean([
        ...(network?.categories?.upis ?? []),
        ...(details?.connected_nodes?.upis ?? []),
        ...nodeUpis,
      ]),
      phones: uniqueClean([
        ...(network?.categories?.phones ?? []),
        ...(details?.connected_nodes?.phones ?? []),
        ...nodePhones,
      ]),
      wallets: uniqueClean([
        ...(network?.categories?.wallets ?? []),
        ...(details?.connected_nodes?.wallets ?? []),
        ...nodeWallets,
      ]),
    };
  }, [network, details, target]);

  const cleanUsername = stripChannelPrefix(details?.username ?? target);
  const rawTitle = details?.title?.trim() ?? "";
  const cleanTitle =
    rawTitle && stripChannelPrefix(rawTitle).toLowerCase() !== cleanUsername.toLowerCase()
      ? rawTitle
      : `@${cleanUsername}`;

  const connectedNodeTotal =
    network?.node_count && network.node_count > 1
      ? network.node_count - 1
      : connectionLists.channels.length +
        connectionLists.handles.length +
        connectionLists.upis.length +
        connectionLists.phones.length +
        connectionLists.wallets.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Channel Intelligence Dossier"
      >
        {/* Official Navy Modal Header */}
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center font-bold text-lg shrink-0">
              {cleanUsername.charAt(0).toUpperCase() || "C"}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif text-lg font-bold text-white truncate max-w-[340px]">
                  {cleanTitle}
                </h2>
                {details && (
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      details.risk_level === "HIGH"
                        ? "bg-red-500/25 text-red-100 border border-red-400/40"
                        : details.risk_level === "MEDIUM"
                        ? "bg-amber-500/25 text-amber-100 border border-amber-400/40"
                        : "bg-emerald-500/25 text-emerald-100 border border-emerald-400/40"
                    }`}
                  >
                    {details.risk_level} Risk
                  </span>
                )}
                {details?.is_verified && (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-blue-500/25 text-blue-100 border border-blue-400/40 px-2 py-0.5 rounded-full">
                    <ShieldCheck size={11} /> Verified
                  </span>
                )}
                {details?.is_scam && (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-red-500/25 text-red-100 border border-red-400/40 px-2 py-0.5 rounded-full">
                    <ShieldAlert size={11} /> Telegram Scam Flag
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-300 mt-0.5 flex-wrap">
                <span className="font-mono text-amber-300">@{cleanUsername}</span>
                {details?.member_count != null && (
                  <span className="inline-flex items-center gap-1">
                    <Users size={11} /> {details.member_count.toLocaleString()} members
                  </span>
                )}
                {details?.telegram_id != null && (
                  <span className="font-mono text-[11px] text-slate-400">
                    ID {details.telegram_id}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {details && (
              <>
                <button
                  type="button"
                  onClick={handleToggleWatch}
                  disabled={watchLoading}
                  className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 ${
                    watching
                      ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-100 hover:bg-red-500/25 hover:border-red-400/40 hover:text-red-100"
                      : "bg-white/10 hover:bg-white/20 border-white/25 text-white"
                  }`}
                  title={watching ? "Remove from watchlist" : "Add channel to watchlist"}
                >
                  {watching ? <Trash2 size={13} /> : <Plus size={13} />}
                  {watchLoading ? "Updating..." : watching ? "Untrack" : "Track Channel"}
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf("dossier")}
                  disabled={pdfDownloading !== null}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg bg-white text-navy-900 hover:bg-navy-50 transition-colors flex items-center gap-1.5"
                >
                  <FileDown size={13} />
                  {pdfDownloading === "dossier" ? "Generating..." : "Dossier PDF"}
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf("chain")}
                  disabled={pdfDownloading !== null}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/25 text-white transition-colors hidden sm:flex items-center gap-1.5"
                >
                  <Link2 size={13} />
                  {pdfDownloading === "chain" ? "Generating..." : "Chain PDF"}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 bg-slate-50 border-b border-slate-200 flex items-center gap-1 overflow-x-auto shrink-0">
          {[
            { id: "dossier", label: "Dossier Overview" },
            {
              id: "network",
              label: `Network & Entities (${connectedNodeTotal})`,
            },
            {
              id: "evidence",
              label: `Intercepted Messages (${details?.sample_messages?.length ?? 0})`,
            },
            { id: "score", label: "Score & Health" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === "score") {
                  void handleSelectScoreTab();
                } else {
                  setActiveTab(tab.id as typeof activeTab);
                }
              }}
              className={`px-4 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-navy-800 text-navy-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#f8fafc]">
          {loading && (
            <div className="flex items-center justify-center gap-3 py-24 text-slate-500 text-sm">
              <RefreshCw size={18} className="animate-spin text-navy-700" />
              <span>Loading channel dossier and network entities...</span>
            </div>
          )}

          {error && !loading && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
              {error}
            </div>
          )}

          {!loading && !error && details && (
            <>
              {/* TAB 1: DOSSIER OVERVIEW */}
              {activeTab === "dossier" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                    <div className="tm-card p-4">
                      <div className="tm-label">Avg Threat Score</div>
                      <div className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
                        {(details.avg_score * 100).toFixed(0)}%
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Classification confidence
                      </div>
                    </div>

                    <div className="tm-card p-4">
                      <div className="tm-label">Flagged Messages</div>
                      <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
                        {details.flagged_count}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        of {details.messages_scanned} scanned
                      </div>
                    </div>

                    <div className="tm-card p-4">
                      <div className="tm-label">High Risk Hits</div>
                      <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                        {details.high_count}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        High-severity illicit offers
                      </div>
                    </div>

                    <div className="tm-card p-4">
                      <div className="tm-label">Connected Entities</div>
                      <div className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">
                        {connectedNodeTotal}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Channels, admins & payment rails
                      </div>
                    </div>
                  </div>

                  {details.description && (
                    <div className="tm-card p-4">
                      <p className="tm-label mb-1.5">Channel Bio / Description</p>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {details.description}
                      </p>
                    </div>
                  )}

                  {details.top_categories.length > 0 && (
                    <div>
                      <p className="tm-label mb-2">Detected Crime Categories</p>
                      <div className="flex flex-wrap gap-2">
                        {details.top_categories.map((c) => (
                          <span
                            key={c}
                            className="bg-white border border-slate-200 text-slate-800 text-xs px-3 py-1 rounded-full inline-flex items-center gap-1.5 font-medium shadow-sm"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                            {formatCategory(c)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Extracted Financial & Contact Identifiers */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <p className="tm-label">Extracted Identifiers & Instruments</p>
                      <span className="text-[11px] text-slate-500">
                        Click copy icon to capture value
                      </span>
                    </div>

                    {details.top_identifiers.length === 0 ? (
                      <div className="text-sm text-slate-500 italic bg-white p-5 rounded-xl border border-slate-200 text-center">
                        No phone, UPI, handle, or wallet identifiers extracted yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {details.top_identifiers.map((it, idx) => {
                          const key = `${it.type}-${it.value}-${idx}`;
                          const isCopied = copiedKey === key;
                          let icon = <Globe size={14} className="text-slate-500 shrink-0" />;
                          if (it.type === "phone") {
                            icon = <Phone size={14} className="text-red-600 shrink-0" />;
                          } else if (it.type === "upi") {
                            icon = <CreditCard size={14} className="text-amber-600 shrink-0" />;
                          } else if (it.type.includes("wallet")) {
                            icon = <Coins size={14} className="text-sky-600 shrink-0" />;
                          } else if (it.type === "handle") {
                            icon = <AtSign size={14} className="text-indigo-600 shrink-0" />;
                          }

                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {icon}
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-semibold text-slate-900 truncate max-w-[280px]">
                                    {it.value}
                                  </div>
                                  <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                                    {formatIdentType(it.type)}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleCopy(it.value, key)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-navy-800 hover:bg-slate-100 transition-colors"
                                title="Copy identifier"
                              >
                                {isCopied ? (
                                  <Check size={14} className="text-emerald-600" />
                                ) : (
                                  <Copy size={14} />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Correlated Identifiers Across Channels */}
                  {details.identifier_correlations && details.identifier_correlations.length > 0 && (
                    <div className="tm-card p-4 space-y-2.5">
                      <p className="tm-label flex items-center gap-1.5">
                        <Network size={13} className="text-navy-700" />
                        Cross-Channel Identifier Correlations
                      </p>
                      <div className="space-y-2">
                        {details.identifier_correlations.map((corr, idx) => (
                          <div
                            key={`${corr.identifier}-${idx}`}
                            className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-500 uppercase text-[10px]">
                                {formatIdentType(corr.type)}
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {corr.identifier}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {corr.other_channels.map((ch) => (
                                <button
                                  key={ch}
                                  type="button"
                                  onClick={() => setTarget(stripChannelPrefix(ch))}
                                  className="font-mono text-[11px] bg-white border border-slate-200 hover:border-navy-400 text-navy-800 px-2 py-0.5 rounded-md transition-colors"
                                >
                                  @{stripChannelPrefix(ch)}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cross-Channel Campaigns */}
                  {details.cross_channel_campaigns && details.cross_channel_campaigns.length > 0 && (
                    <div className="tm-card p-4 space-y-2.5">
                      <p className="tm-label">Coordinated Cross-Channel Campaigns</p>
                      <div className="space-y-2">
                        {details.cross_channel_campaigns.map((camp, idx) => (
                          <div
                            key={idx}
                            className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs"
                          >
                            <p className="text-slate-700 italic line-clamp-2">"{camp.excerpt}"</p>
                            <div className="flex flex-wrap gap-1.5">
                              {camp.other_postings.map((p, i) => (
                                <button
                                  key={`${p.channel}-${i}`}
                                  type="button"
                                  onClick={() => setTarget(stripChannelPrefix(p.channel))}
                                  className="inline-flex items-center gap-1.5 bg-white border border-slate-200 hover:border-navy-400 text-navy-800 px-2 py-0.5 rounded-md font-mono text-[11px]"
                                >
                                  <span>@{stripChannelPrefix(p.channel)}</span>
                                  {p.date && (
                                    <span className="text-slate-400 font-sans">
                                      {formatRelativeTime(p.date)}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: NETWORK & ENTITIES */}
              {activeTab === "network" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200 text-xs flex-wrap gap-3">
                    <div className="flex items-center gap-4 flex-wrap text-slate-700 font-medium">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-navy-800" /> Target Channel
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-pink-700" /> Linked Channel
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-violet-700" /> Admin Handle
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-600" /> UPI ID
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Phone
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Crypto Wallet
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fitCySafely(cyRef, 30)}
                        className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                        title="Fit network"
                      >
                        <Maximize2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setExpanding(true);
                          try {
                            const res = await expandChannelNetwork(cleanUsername, {
                              max_hops: 2,
                              limit: 20,
                              persist: false,
                              verify: false,
                            });
                            setExpandResult(res);
                          } finally {
                            setExpanding(false);
                          }
                        }}
                        disabled={expanding}
                        className="tm-btn-sm bg-navy-50 hover:bg-navy-100 border-navy-200 text-navy-800"
                        title="Expand syndicate network offline from stored links & shared identifiers"
                      >
                        <Share2 size={12} />
                        {expanding ? "Growing..." : "Grow network from here"}
                      </button>
                      <button
                        type="button"
                        onClick={() => zoomCyCentered(cyRef, 1.25)}
                        className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                        title="Zoom in"
                      >
                        <ZoomIn size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => zoomCyCentered(cyRef, 0.8)}
                        className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                        title="Zoom out"
                      >
                        <ZoomOut size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="h-[360px] bg-slate-50 border border-slate-200 rounded-xl relative overflow-hidden">
                    {network && network.elements.length > 0 ? (
                      <CytoscapeComponent
                        key={`${cleanUsername}-${network.elements.length}`}
                        elements={network.elements as any}
                        stylesheet={CY_MODAL_STYLESHEET as any}
                        wheelSensitivity={0.18}
                        style={{ width: "100%", height: "100%" }}
                        layout={{
                          name: "concentric",
                          concentric: (node: any) => {
                            if (node.data("is_root")) return 12;
                            const t = String(node.data("type") ?? "");
                            if (t === "channel") return 8;
                            if (t === "handle") return 4;
                            return 1;
                          },
                          levelWidth: () => 1,
                          minNodeSpacing: 14,
                          spacingFactor: 0.65,
                          padding: 32,
                          animate: false,
                        } as any}
                        cy={(cy) => {
                          setCyRef(cy);
                          cy.off("tap pan layoutstop");
                          cy.on("tap", "node", (evt) => {
                            const data = evt.target.data() as Record<string, unknown>;
                            setSelectedGraphNode((prev) =>
                              prev?.id === data.id ? null : data
                            );
                          });
                          cy.on("tap", (evt) => {
                            if (evt.target === cy) {
                              setSelectedGraphNode(null);
                            }
                          });
                          bindSafeCyViewport(cy, 30);
                        }}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full text-slate-500 text-sm">
                        No graph connections discovered yet for this channel.
                      </div>
                    )}
                  </div>

                  {selectedGraphNode && (
                    <div className="bg-white border border-navy-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
                      <div>
                        <span className="text-slate-500 font-medium">Focused Node: </span>
                        <span className="font-mono font-bold text-slate-900 ml-1">
                          {String(selectedGraphNode.label ?? "")}
                        </span>
                        <span className="text-slate-500 ml-2">
                          ({formatEnumLabel(String(selectedGraphNode.type ?? "entity"))})
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {selectedGraphNode.type === "channel" && !selectedGraphNode.is_root && (
                          <button
                            type="button"
                            onClick={() =>
                              setTarget(stripChannelPrefix(String(selectedGraphNode.label ?? "")))
                            }
                            className="font-medium text-navy-700 hover:underline"
                          >
                            Inspect Channel &rarr;
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedGraphNode(null)}
                          className="text-slate-500 hover:text-slate-800 font-medium"
                        >
                          Show All
                        </button>
                      </div>
                    </div>
                  )}

                  {expandResult && (
                    <div className="bg-white border border-indigo-200 p-3.5 rounded-xl space-y-2 text-xs shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-indigo-900">
                          Offline Network Expansion ({expandResult.frontier_count} channels
                          discovered)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          BFS depth {expandResult.max_hops} · {expandResult.mode}
                        </span>
                      </div>
                      {expandResult.frontier.length === 0 ? (
                        <p className="text-slate-500">No additional linked channels found.</p>
                      ) : (
                        <div className="max-h-44 overflow-y-auto space-y-1.5">
                          {expandResult.frontier.map((item) => (
                            <div
                              key={item.username}
                              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setTarget(stripChannelPrefix(item.username))}
                                  className="font-mono text-navy-800 font-semibold hover:underline"
                                >
                                  @{stripChannelPrefix(item.username)}
                                </button>
                                <span className="text-[11px] text-slate-500 ml-2">
                                  hop {item.hop}
                                </span>
                                {item.evidence.length > 0 && (
                                  <p className="text-[11px] text-slate-500 font-mono truncate">
                                    {item.evidence.slice(0, 3).join(" · ")}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {item.reasons.map((r) => (
                                  <span
                                    key={r}
                                    className="text-[10px] bg-indigo-50 border border-indigo-200 text-indigo-700 px-1.5 py-0.5 rounded font-medium"
                                  >
                                    {formatEnumLabel(r)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Connection Lists (merged categories + graph elements) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="tm-card p-3.5">
                      <div className="text-slate-700 font-semibold mb-2 flex items-center justify-between">
                        <span>Linked Channels</span>
                        <span className="text-slate-500 font-mono font-normal">
                          {connectionLists.channels.length}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {connectionLists.channels.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setTarget(c)}
                            className="block font-mono text-pink-700 hover:underline truncate text-left w-full"
                          >
                            @{c}
                          </button>
                        ))}
                        {connectionLists.channels.length === 0 && (
                          <span className="text-slate-400 italic">None</span>
                        )}
                      </div>
                    </div>

                    <div className="tm-card p-3.5">
                      <div className="text-slate-700 font-semibold mb-2 flex items-center justify-between">
                        <span>Admins & Handles</span>
                        <span className="text-slate-500 font-mono font-normal">
                          {connectionLists.handles.length}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {connectionLists.handles.map((h) => (
                          <div key={h} className="font-mono text-violet-700 truncate">
                            @{h}
                          </div>
                        ))}
                        {connectionLists.handles.length === 0 && (
                          <span className="text-slate-400 italic">None</span>
                        )}
                      </div>
                    </div>

                    <div className="tm-card p-3.5">
                      <div className="text-slate-700 font-semibold mb-2 flex items-center justify-between">
                        <span>Phones, UPIs & Wallets</span>
                        <span className="text-slate-500 font-mono font-normal">
                          {connectionLists.phones.length +
                            connectionLists.upis.length +
                            connectionLists.wallets.length}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {connectionLists.phones.map((p) => (
                          <div key={`p-${p}`} className="font-mono text-red-700 truncate">
                            {p}
                          </div>
                        ))}
                        {connectionLists.upis.map((u) => (
                          <div key={`u-${u}`} className="font-mono text-orange-700 truncate">
                            {u}
                          </div>
                        ))}
                        {connectionLists.wallets.map((w) => (
                          <div key={`w-${w}`} className="font-mono text-sky-700 truncate">
                            {w}
                          </div>
                        ))}
                        {connectionLists.phones.length +
                          connectionLists.upis.length +
                          connectionLists.wallets.length ===
                          0 && <span className="text-slate-400 italic">None</span>}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: EVIDENCE & INTERCEPTED MESSAGES */}
              {activeTab === "evidence" && (
                <div className="space-y-3">
                  {details.sample_messages.length === 0 ? (
                    <div className="text-center py-16 text-slate-500 text-sm bg-white border border-slate-200 rounded-xl">
                      No flagged messages recorded for this channel yet.
                    </div>
                  ) : (
                    details.sample_messages.map((msg, i) => {
                      const prov = formatProvenance(msg.provenance_status);
                      return (
                        <div
                          key={msg.id ?? i}
                          className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 border-l-4 border-l-red-600 shadow-sm"
                        >
                          <div className="flex items-center justify-between text-xs text-slate-500 flex-wrap gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-slate-900 font-bold">
                                Intercept #{i + 1}
                              </span>
                              <span className="bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                                {msg.risk_points != null
                                  ? `${msg.risk_points.toFixed(1)}/30 pts (${(msg.score * 100).toFixed(0)}%)`
                                  : `${(msg.score * 100).toFixed(0)}% Threat`}
                              </span>
                              {msg.risk_tier && (
                                <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
                                  {msg.risk_tier}
                                </span>
                              )}
                              {msg.is_new_watchlist && (
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-semibold">
                                  New Watchlist Msg
                                </span>
                              )}
                              {msg.date && (
                                <span className="text-slate-500">
                                  {formatDateTime(msg.date)}
                                </span>
                              )}
                              {msg.provenance_status && (
                                <span className="bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-md text-[10px] font-medium">
                                  {prov.label}
                                </span>
                              )}
                              {msg.phash && (
                                <span
                                  className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md font-mono text-[10px]"
                                  title="Perceptual image hash for duplicate poster matching"
                                >
                                  <Fingerprint size={10} /> pHash {msg.phash.slice(0, 10)}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 text-slate-500">
                              {msg.views != null && (
                                <span className="flex items-center gap-1">
                                  <Eye size={12} /> {msg.views.toLocaleString()}
                                </span>
                              )}
                              {msg.forwards != null && (
                                <span className="flex items-center gap-1">
                                  <Forward size={12} /> {msg.forwards.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>

                          <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50/70 border border-slate-200/80 rounded-lg p-3">
                            <HighlightedText
                              text={msg.text}
                              terms={msg.matched_terms ?? []}
                            />
                          </p>

                          {msg.ocr_text && (
                            <div className="bg-amber-50/60 border border-amber-200 rounded-lg px-3 py-2 text-xs text-slate-800 font-mono">
                              <span className="font-sans text-[10px] font-semibold uppercase text-amber-800 block mb-0.5">
                                Poster OCR Text
                              </span>
                              <HighlightedText
                                text={msg.ocr_text}
                                terms={msg.matched_terms ?? []}
                              />
                            </div>
                          )}

                          {/* Per-message extracted identifiers (clickable copy chips) */}
                          {msg.identifiers && msg.identifiers.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {msg.identifiers.map((id, idx) => {
                                const key = `msg-${i}-${id.type}-${id.value}-${idx}`;
                                const copied = copiedKey === key;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => handleCopy(id.value, key)}
                                    title="Click to copy identifier"
                                    className="text-[11px] bg-navy-50 hover:bg-navy-100 border border-navy-200 text-navy-900 px-2 py-0.5 rounded-md font-mono inline-flex items-center gap-1.5 transition-colors"
                                  >
                                    <span className="font-sans text-[10px] font-semibold text-navy-600 uppercase">
                                      {formatIdentType(id.type)}
                                    </span>
                                    <span>{id.value}</span>
                                    {copied ? (
                                      <Check size={10} className="text-emerald-600" />
                                    ) : (
                                      <Copy size={10} className="text-slate-400" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {msg.matched_terms && msg.matched_terms.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {msg.matched_terms.slice(0, 8).map((term) => (
                                <span
                                  key={term}
                                  className="text-[10px] font-mono bg-amber-50 border border-amber-200 text-amber-900 px-2 py-0.5 rounded"
                                >
                                  {term}
                                </span>
                              ))}
                            </div>
                          )}

                          {msg.risk_engine && (
                            <RiskBreakdownCard breakdown={msg.risk_engine} compact />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 4: SCORE & POLLING HEALTH */}
              {activeTab === "score" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="lg:col-span-2">
                    <ScoreBreakdownPanel
                      score={channelScore}
                      loading={scoreLoading}
                      topRiskEngine={
                        details.sample_messages.find((m) => m.risk_engine)?.risk_engine ?? null
                      }
                    />
                  </div>

                  <div className="space-y-4">
                    <div className="tm-card p-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <Activity size={16} className="text-navy-700" />
                        <p className="tm-label">Channel Monitoring Status</p>
                      </div>

                      {health ? (
                        <div className="space-y-2.5 text-xs">
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Poll Tier</span>
                            <span className="font-mono font-semibold text-slate-900 uppercase">
                              {health.poll_tier}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Status</span>
                            <span
                              className={`font-semibold px-2 py-0.5 rounded-full ${
                                health.error_state
                                  ? "bg-red-50 text-red-700 border border-red-200"
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              }`}
                            >
                              {formatEnumLabel(health.channel_status)}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Consecutive Errors</span>
                            <span className="font-mono font-semibold text-slate-900">
                              {health.consecutive_error_count}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5">
                            <span className="text-slate-500">Last Poll Attempt</span>
                            <span className="text-slate-700">
                              {formatRelativeTime(health.last_poll_attempted_at)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          {watching
                            ? "Polling telemetry will populate after the next collection cycle."
                            : "Channel is discovered from recon and not yet actively polled on the watchlist."}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
