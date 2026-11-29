import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core } from "cytoscape";
import {
  FolderOpen,
  HelpCircle,
  LayoutGrid,
  Link2,
  Maximize2,
  Network,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  Table2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  api,
  expandChannelNetwork,
  fetchEgoGraph,
  fetchGraph,
} from "../api/client";
import type { GraphData, NetworkExpandResult } from "../api/client";
import ChannelDetailModal from "../components/ChannelDetailModal";
import PageHeader from "../components/PageHeader";
import {
  formatCategory,
  formatEnumLabel,
  formatGraphLabel,
  formatIdentType,
  stripChannelPrefix,
} from "../utils/formatters";
import {
  CY_FOCUS_STYLES,
  applyNodeFocusDimming,
  bindSafeCyViewport,
  fitCySafely,
  zoomCyCentered,
} from "../utils/cyViewport";

interface ClusterSummary {
  size: number;
  members: string[];
}

interface ParsedNode {
  id: string;
  label: string;
  raw: string;
  type: string;
  color: string;
  degree: number;
  title?: string;
  risk_level?: string;
  messages_scanned?: number;
  flagged_count?: number;
  member_count?: number | null;
  top_categories?: string[];
}

interface SelectedNodeInfo extends ParsedNode {
  neighbors: Array<{
    id: string;
    label: string;
    type: string;
    reason: string;
    raw: string;
  }>;
}

const NODE_COLORS = {
  channel: "#16325b",
  phone: "#dc2626",
  upi: "#ea580c",
  handle: "#6d28d9",
  wallet: "#0284c7",
  site: "#0d9488",
  bank_account: "#b45309",
  other: "#64748b",
};

const RISK_BADGE: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
  LOW: "bg-slate-100 text-slate-700 border-slate-200",
};

function explainEdgeReason(rawReason: string): string {
  const parts = rawReason
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
  const mapped = parts.map((r) => {
    switch (r) {
      case "shared_identifier":
        return "Shared contact across channels";
      case "shared_handle":
        return "Shared @handle";
      case "extracted_contact":
        return "Found in channel posts";
      case "connected_channel":
        return "Linked / promoted channel";
      case "channel_bot":
        return "Connected automated bot";
      case "forwarded_from":
        return "Forwarded message source";
      case "near_duplicate_text":
        return "Matching ad text";
      case "near_duplicate_image":
        return "Reused poster image";
      default:
        return formatEnumLabel(r);
    }
  });
  return Array.from(new Set(mapped)).join(" · ");
}

function friendlyEntityType(type: string): string {
  if (type === "channel") return "Telegram Channel";
  if (type === "handle") return "Telegram @Handle / Bot";
  if (type === "upi") return "UPI Payment ID";
  if (type === "phone") return "Phone Number";
  if (type === "site") return "Website / Domain";
  if (type === "bank_account") return "Bank Account";
  if (type.startsWith("wallet")) return "Crypto Wallet";
  return formatIdentType(type);
}

const CY_STYLESHEET = [
  {
    selector: "node",
    style: {
      label: "data(displayLabel)",
      "background-color": "data(color)",
      color: "#0f172a",
      "font-size": "10.5px",
      "font-family": "'IBM Plex Mono', monospace",
      "font-weight": 500,
      "text-valign": "bottom",
      "text-margin-y": "6px",
      "text-background-color": "#ffffff",
      "text-background-opacity": 0.94,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
      width: 26,
      height: 26,
      "border-width": 2,
      "border-color": "#ffffff",
    },
  },
  {
    selector: 'node[type = "channel"]',
    style: {
      shape: "round-rectangle",
      width: 34,
      height: 26,
      "background-color": NODE_COLORS.channel,
      "font-weight": 700,
    },
  },
  {
    selector: 'node[type = "phone"]',
    style: { "background-color": NODE_COLORS.phone },
  },
  {
    selector: 'node[type = "upi"]',
    style: { "background-color": NODE_COLORS.upi },
  },
  {
    selector: 'node[type = "handle"]',
    style: { "background-color": NODE_COLORS.handle },
  },
  {
    selector: 'node[type ^= "wallet"]',
    style: { "background-color": NODE_COLORS.wallet },
  },
  {
    selector: 'node[type = "site"]',
    style: { "background-color": NODE_COLORS.site },
  },
  {
    selector: 'node[type = "bank_account"]',
    style: { "background-color": NODE_COLORS.bank_account },
  },
  {
    selector: "node:selected",
    style: {
      "border-width": 3.5,
      "border-color": "#f59e0b",
    },
  },
  {
    selector: "edge",
    style: {
      width: 1.75,
      "line-color": "#cbd5e1",
      "target-arrow-color": "#94a3b8",
      "curve-style": "bezier",
      opacity: 0.9,
    },
  },
  {
    selector: 'edge[reason *= "shared_identifier"]',
    style: {
      "line-color": "#dc2626",
      width: 2.5,
    },
  },
  {
    selector: 'edge[reason *= "connected_channel"], edge[reason *= "channel_bot"]',
    style: {
      "line-color": "#2563eb",
      width: 2,
    },
  },
  {
    selector: 'edge[reason *= "forwarded_from"]',
    style: {
      "line-color": "#7c3aed",
      width: 2,
    },
  },
  {
    selector: 'edge[reason *= "near_duplicate"]',
    style: {
      "line-color": "#d97706",
      "line-style": "dashed",
      width: 2,
    },
  },
  ...CY_FOCUS_STYLES,
];

export default function GraphPage() {
  const navigate = useNavigate();
  const [graphData, setGraphData] = useState<GraphData | null>(null);
  const [clusters, setClusters] = useState<ClusterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [egoNode, setEgoNode] = useState<string | null>(null);
  const [selectedInfo, setSelectedInfo] = useState<SelectedNodeInfo | null>(null);
  const [filterMode, setFilterMode] = useState<"syndicate" | "all" | "channels" | "actors">(
    "syndicate"
  );
  const [viewMode, setViewMode] = useState<"map" | "table">("map");
  const [layoutName, setLayoutName] = useState<"cose" | "concentric" | "circle" | "breadthfirst">(
    "cose"
  );
  const [showGuide, setShowGuide] = useState(true);
  const [cyRef, setCyRef] = useState<Core | null>(null);
  const [expandResult, setExpandResult] = useState<NetworkExpandResult | null>(null);
  const [expanding, setExpanding] = useState(false);
  const [inspectChannel, setInspectChannel] = useState<string | null>(null);

  const loadFull = useCallback(async () => {
    setLoading(true);
    setEgoNode(null);
    setSelectedInfo(null);
    setExpandResult(null);
    try {
      const [g, clusterRes] = await Promise.all([
        fetchGraph(500),
        api
          .get<{ cluster_count: number; clusters: ClusterSummary[] }>("/graph/clusters")
          .then((r) => r.data)
          .catch(() => null),
      ]);
      setGraphData(g);
      if (clusterRes?.clusters) setClusters(clusterRes.clusters);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFull();
  }, [loadFull]);

  useEffect(() => {
    if (!cyRef) return;
    const container = cyRef.container();
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      cyRef.resize();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [cyRef]);

  useEffect(() => {
    applyNodeFocusDimming(cyRef, selectedInfo?.id ?? null);
  }, [cyRef, selectedInfo?.id, filterMode, layoutName, searchTerm, egoNode, graphData]);

  const parsedGraph = useMemo(() => {
    const nodeMap = new Map<string, ParsedNode>();
    const edges: Array<{ source: string; target: string; reason: string; weight: number }> = [];
    if (!graphData) return { nodes: [] as ParsedNode[], edges, nodeMap };

    for (const el of graphData.elements) {
      const d = el.data as Record<string, unknown>;
      if (d.source && d.target) {
        edges.push({
          source: String(d.source),
          target: String(d.target),
          reason: String(d.reason ?? "linked"),
          weight: Number(d.weight ?? 1),
        });
      } else if (d.id) {
        const id = String(d.id);
        const type = String(d.type ?? "unknown");
        const parsed: ParsedNode = {
          id,
          label: formatGraphLabel(String(d.label ?? id), type),
          raw: String(d.raw ?? id),
          type,
          color: String(d.color ?? "#64748b"),
          degree: Number(d.degree ?? 0),
          title: typeof d.title === "string" ? d.title : undefined,
          risk_level: typeof d.risk_level === "string" ? d.risk_level : undefined,
          messages_scanned:
            typeof d.messages_scanned === "number" ? d.messages_scanned : undefined,
          flagged_count: typeof d.flagged_count === "number" ? d.flagged_count : undefined,
          member_count: typeof d.member_count === "number" ? d.member_count : null,
          top_categories: Array.isArray(d.top_categories)
            ? d.top_categories.map(String)
            : undefined,
        };
        nodeMap.set(id, parsed);
      }
    }
    return { nodes: Array.from(nodeMap.values()), edges, nodeMap };
  }, [graphData]);

  // Identify contact actors shared by 2+ Telegram channels (highest investigative leads)
  const crossChannelLeads = useMemo(() => {
    const contactToChannels = new Map<string, { contact: ParsedNode; channels: string[] }>();
    for (const e of parsedGraph.edges) {
      const n1 = parsedGraph.nodeMap.get(e.source);
      const n2 = parsedGraph.nodeMap.get(e.target);
      if (!n1 || !n2) continue;
      if (n1.type === "channel" && n2.type !== "channel") {
        const entry = contactToChannels.get(n2.id) ?? { contact: n2, channels: [] };
        if (!entry.channels.includes(n1.label)) entry.channels.push(n1.label);
        contactToChannels.set(n2.id, entry);
      } else if (n2.type === "channel" && n1.type !== "channel") {
        const entry = contactToChannels.get(n1.id) ?? { contact: n1, channels: [] };
        if (!entry.channels.includes(n2.label)) entry.channels.push(n2.label);
        contactToChannels.set(n1.id, entry);
      }
    }
    return Array.from(contactToChannels.values())
      .filter((x) => x.channels.length >= 2)
      .sort((a, b) => b.channels.length - a.channels.length);
  }, [parsedGraph]);

  const selectNodeById = useCallback(
    (nodeId: string, dataSource?: GraphData | null) => {
      const g = dataSource ?? graphData;
      if (!g) return;
      const nodeEl = g.elements.find((el) => !el.data.source && el.data.id === nodeId);
      if (!nodeEl) return;

      const neighbors: SelectedNodeInfo["neighbors"] = [];
      for (const el of g.elements) {
        if (!el.data.source) continue;
        const src = String(el.data.source);
        const tgt = String(el.data.target);
        if (src !== nodeId && tgt !== nodeId) continue;
        const otherId = src === nodeId ? tgt : src;
        const other = g.elements.find((n) => !n.data.source && n.data.id === otherId);
        if (!other) continue;
        const typ = String(other.data.type ?? "unknown");
        neighbors.push({
          id: otherId,
          label: formatGraphLabel(String(other.data.label ?? otherId), typ),
          raw: String(other.data.raw ?? otherId),
          type: typ,
          reason: String(el.data.reason ?? "linked"),
        });
      }

      const d = nodeEl.data as Record<string, unknown>;
      const typ = String(d.type ?? "unknown");
      setSelectedInfo({
        id: nodeId,
        label: formatGraphLabel(String(d.label ?? nodeId), typ),
        raw: String(d.raw ?? nodeId),
        type: typ,
        color: String(d.color ?? "#64748b"),
        degree: Number(d.degree ?? neighbors.length),
        title: typeof d.title === "string" ? d.title : undefined,
        risk_level: typeof d.risk_level === "string" ? d.risk_level : undefined,
        messages_scanned:
          typeof d.messages_scanned === "number" ? d.messages_scanned : undefined,
        flagged_count: typeof d.flagged_count === "number" ? d.flagged_count : undefined,
        member_count: typeof d.member_count === "number" ? d.member_count : null,
        top_categories: Array.isArray(d.top_categories)
          ? d.top_categories.map(String)
          : undefined,
        neighbors,
      });
      setExpandResult(null);
    },
    [graphData]
  );

  const handleFocusEgo = async (nodeId: string) => {
    setLoading(true);
    setEgoNode(nodeId);
    try {
      const g = await fetchEgoGraph(nodeId, 2);
      setGraphData(g);
      // Select focused node immediately inside its ego view so details stay visible
      const matched = g.elements.find(
        (el) =>
          !el.data.source &&
          (el.data.id === nodeId ||
            String(el.data.id).toLowerCase() === nodeId.toLowerCase() ||
            `ch:${stripChannelPrefix(nodeId).toLowerCase()}` ===
              String(el.data.id).toLowerCase())
      );
      if (matched?.data?.id) {
        selectNodeById(String(matched.data.id), g);
      } else {
        setSelectedInfo(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Build Cytoscape elements + matching filtered list for the Detailed Table
  const { filteredElements, visibleNodes, neighborLookup } = useMemo(() => {
    if (!graphData) {
      return {
        filteredElements: [] as Array<{ data: Record<string, unknown> }>,
        visibleNodes: [] as ParsedNode[],
        neighborLookup: new Map<string, Array<{ label: string; type: string; reason: string }>>(),
      };
    }

    const term = searchTerm.trim().toLowerCase();
    const visibleNodeIds = new Set<string>();

    const degMap = new Map<string, number>();
    for (const e of parsedGraph.edges) {
      degMap.set(e.source, (degMap.get(e.source) ?? 0) + 1);
      degMap.set(e.target, (degMap.get(e.target) ?? 0) + 1);
    }

    for (const n of parsedGraph.nodes) {
      if (filterMode === "channels" && n.type !== "channel") continue;
      if (filterMode === "actors" && n.type === "channel") continue;
      if (filterMode === "syndicate" && !term && !egoNode && (degMap.get(n.id) ?? 0) === 0) {
        continue;
      }
      if (term) {
        const hay = `${n.id} ${n.label} ${n.raw} ${n.title ?? ""}`.toLowerCase();
        if (!hay.includes(term)) continue;
      }
      visibleNodeIds.add(n.id);
    }

    if (term) {
      const extra = new Set<string>();
      for (const e of parsedGraph.edges) {
        if (visibleNodeIds.has(e.source)) extra.add(e.target);
        if (visibleNodeIds.has(e.target)) extra.add(e.source);
      }
      extra.forEach((id) => visibleNodeIds.add(id));
    }

    const rawNodes = graphData.elements.filter(
      (el) => !el.data.source && visibleNodeIds.has(String(el.data.id))
    );
    const mappedNodes = rawNodes.map((n) => {
      const typ = String(n.data.type ?? "");
      const displayLabel = formatGraphLabel(String(n.data.label ?? n.data.id ?? ""), typ);
      return {
        data: {
          ...n.data,
          displayLabel,
        },
      };
    });

    const mappedEdges = graphData.elements.filter(
      (el) =>
        Boolean(el.data.source) &&
        visibleNodeIds.has(String(el.data.source)) &&
        visibleNodeIds.has(String(el.data.target))
    );

    const visList = parsedGraph.nodes
      .filter((n) => visibleNodeIds.has(n.id))
      .sort((a, b) => {
        if (a.type === "channel" && b.type !== "channel") return -1;
        if (a.type !== "channel" && b.type === "channel") return 1;
        return b.degree - a.degree;
      });

    const nbLookup = new Map<string, Array<{ label: string; type: string; reason: string }>>();
    for (const e of parsedGraph.edges) {
      if (!visibleNodeIds.has(e.source) || !visibleNodeIds.has(e.target)) continue;
      const nSrc = parsedGraph.nodeMap.get(e.source);
      const nTgt = parsedGraph.nodeMap.get(e.target);
      if (nSrc && nTgt) {
        const l1 = nbLookup.get(nSrc.id) ?? [];
        l1.push({ label: nTgt.label, type: nTgt.type, reason: e.reason });
        nbLookup.set(nSrc.id, l1);

        const l2 = nbLookup.get(nTgt.id) ?? [];
        l2.push({ label: nSrc.label, type: nSrc.type, reason: e.reason });
        nbLookup.set(nTgt.id, l2);
      }
    }

    return {
      filteredElements: [...mappedNodes, ...mappedEdges],
      visibleNodes: visList,
      neighborLookup: nbLookup,
    };
  }, [graphData, parsedGraph, filterMode, searchTerm, egoNode]);

  const channelNodesCount = useMemo(
    () => parsedGraph.nodes.filter((n) => n.type === "channel").length,
    [parsedGraph.nodes]
  );
  const contactNodesCount = Math.max(0, parsedGraph.nodes.length - channelNodesCount);
  const multiClusters = useMemo(() => clusters.filter((c) => c.size > 1), [clusters]);
  const singletonsCount = Math.max(0, clusters.length - multiClusters.length);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <PageHeader
        section="Network Intelligence"
        title="Syndicate & Network Investigation"
        description="Trace how suspicious Telegram channels connect through shared phone numbers, UPI payment IDs, @handles, crypto wallets, and automated bots."
        icon={Network}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="tm-btn-secondary text-xs"
            >
              <HelpCircle size={13} />
              {showGuide ? "Hide Guide" : "How to Read"}
            </button>
            {egoNode && (
              <button
                type="button"
                onClick={loadFull}
                className="tm-btn-secondary text-xs"
              >
                <RotateCcw size={13} />
                Back to Full Network
              </button>
            )}
            <button
              type="button"
              onClick={loadFull}
              disabled={loading}
              className="tm-btn-primary text-xs"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              Refresh Network
            </button>
          </div>
        }
      />

      {/* Self-Explaining Investigator Quick Guide */}
      {showGuide && (
        <div className="tm-card bg-navy-50/50 border-navy-200 px-5 py-4 relative">
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="absolute top-3 right-3 text-slate-400 hover:text-slate-700"
            aria-label="Dismiss guide"
          >
            <X size={15} />
          </button>
          <p className="text-xs font-bold uppercase tracking-wider text-navy-900 mb-2">
            How to Investigate on This Page
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-700">
            <div className="bg-white/90 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <p className="font-semibold text-navy-900 mb-0.5">1. Understand the Map</p>
              <p className="text-slate-600 leading-relaxed">
                <strong>Navy squares</strong> are Telegram channels.{" "}
                <strong>Colored circles</strong> are phone numbers, UPI IDs, @handles, bots, and
                wallets extracted from their messages.
              </p>
            </div>
            <div className="bg-white/90 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <p className="font-semibold text-navy-900 mb-0.5">2. Spot Shared Syndicates</p>
              <p className="text-slate-600 leading-relaxed">
                Red lines mark <strong>Cross-Channel Bridges</strong> where the same contact or
                operator appears across multiple separate channels.
              </p>
            </div>
            <div className="bg-white/90 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <p className="font-semibold text-navy-900 mb-0.5">3. Inspect Details &amp; Dossiers</p>
              <p className="text-slate-600 leading-relaxed">
                Click any node, lead, or switch to <strong>Detailed Table</strong> to read scanned
                counts, risk levels, full channel dossiers, and search all mentions.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tm-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-navy-50 text-navy-800 flex items-center justify-center shrink-0">
            <Radio size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Channels Mapped</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{channelNodesCount}</p>
            <p className="text-[11px] text-slate-500 truncate">Telegram hubs &amp; targets</p>
          </div>
        </div>

        <div className="tm-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
            <Users size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Extracted Contacts</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{contactNodesCount}</p>
            <p className="text-[11px] text-slate-500 truncate">Phones, UPIs, handles, wallets</p>
          </div>
        </div>

        <div className="tm-card p-4 flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              crossChannelLeads.length > 0
                ? "bg-red-50 text-red-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <Link2 size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Cross-Channel Bridges</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {crossChannelLeads.length}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Shared operators linking 2+ ch</p>
          </div>
        </div>

        <div className="tm-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Share2 size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Connected Syndicates</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {multiClusters.length}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Multi-entity linked clusters
            </p>
          </div>
        </div>
      </div>

      {/* Controls & Plain-English Legend */}
      <div className="tm-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Entity Filter Tabs */}
            <div className="inline-flex bg-slate-100 rounded-lg p-1 gap-1 flex-wrap">
              {(
                [
                  ["syndicate", "Connected Syndicates"],
                  ["all", "All Entities"],
                  ["channels", "Channels Only"],
                  ["actors", "Contacts & Wallets"],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`text-xs font-medium px-3 py-1 rounded-md transition-colors ${
                    filterMode === mode
                      ? "bg-white text-navy-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Visual Map vs Detailed Table Toggle */}
            <div className="inline-flex bg-slate-100 rounded-lg p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-md transition-colors ${
                  viewMode === "map"
                    ? "bg-navy-800 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid size={12} />
                Network Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-md transition-colors ${
                  viewMode === "table"
                    ? "bg-navy-800 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Table2 size={12} />
                Detailed Table ({visibleNodes.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search @channel, UPI, phone..."
                className="tm-input pl-8 py-1.5 text-xs w-56"
              />
            </div>

            {viewMode === "map" && (
              <>
                <select
                  value={layoutName}
                  onChange={(e) => setLayoutName(e.target.value as typeof layoutName)}
                  className="tm-select text-xs py-1.5"
                  title="Arrange map nodes"
                >
                  <option value="cose">Auto Cluster Map</option>
                  <option value="breadthfirst">Hierarchy Tree</option>
                  <option value="concentric">Ring View</option>
                  <option value="circle">Circle View</option>
                </select>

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
                <button
                  type="button"
                  onClick={() => fitCySafely(cyRef, 36)}
                  className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                  title="Center and fit network to screen"
                >
                  <Maximize2 size={13} />
                  Fit View
                </button>
              </>
            )}
          </div>
        </div>

        {/* Clear Plain-English Visual Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 font-medium">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-2.5 rounded-sm bg-navy-800" /> Telegram Channel
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Phone
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600" /> UPI ID
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-700" /> @Handle / Bot
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Crypto Wallet
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-600" /> Website
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-red-600" /> Shared Across Channels
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-blue-600" /> Linked Channel / Bot
            </span>
          </div>

          {graphData && (
            <div className="flex items-center gap-3 text-slate-500 tabular-nums text-[11.5px]">
              <span>
                Showing <strong className="text-slate-900">{visibleNodes.length}</strong> of{" "}
                <strong className="text-slate-900">{graphData.node_count}</strong> entities
              </span>
              <span>·</span>
              <span>
                <strong className="text-slate-900">{graphData.edge_count}</strong> links
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Focused Node Highlight Indicator */}
      {selectedInfo && viewMode === "map" && (
        <div className="tm-card bg-navy-50/80 border-navy-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-navy-950">
            <Network size={14} className="text-navy-700 shrink-0" />
            <span>
              <strong>Highlighting Connections:</strong>{" "}
              <code className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-navy-200">
                {selectedInfo.label}
              </code>{" "}
              &amp; {selectedInfo.neighbors.length} connected{" "}
              {selectedInfo.neighbors.length === 1 ? "entity" : "entities"} (unrelated nodes
              dimmed).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedInfo(null)}
            className="tm-btn-sm bg-white hover:bg-navy-100 border-navy-300 text-navy-900 font-semibold"
          >
            <X size={12} />
            Clear Focus
          </button>
        </div>
      )}

      {/* Focused Subgraph Indicator */}
      {egoNode && (
        <div className="tm-card bg-amber-50/70 border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-950">
            <Share2 size={14} className="text-amber-700 shrink-0" />
            <span>
              <strong>Focused Sub-Network:</strong> Showing entities connected within 2 hops of{" "}
              <code className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-amber-200">
                {formatGraphLabel(egoNode)}
              </code>{" "}
              ({graphData?.node_count ?? 0} entities, {graphData?.edge_count ?? 0} links).
            </span>
          </div>
          <button
            type="button"
            onClick={loadFull}
            className="tm-btn-sm bg-white hover:bg-amber-100 border-amber-300 text-amber-900 font-semibold"
          >
            <RotateCcw size={12} /> Show Entire Network
          </button>
        </div>
      )}

      {/* Main Split: Network Map / Table (2/3) + Investigator Details Panel (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 tm-card p-3 overflow-hidden">
          {loading ? (
            <div className="cy-container flex items-center justify-center text-slate-500 text-sm">
              Building syndicate investigation graph...
            </div>
          ) : visibleNodes.length === 0 ? (
            <div className="cy-container flex flex-col items-center justify-center text-center px-6">
              <Network size={30} className="text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                No network entities match the current filter
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                {searchTerm
                  ? "Try clearing your search box or switching to All Entities."
                  : "Run a discovery scan in Channel Scanner or import a dataset to extract connected channels, phones, UPIs, and handles."}
              </p>
              {(searchTerm || filterMode !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setFilterMode("all");
                  }}
                  className="mt-3 tm-btn-secondary text-xs"
                >
                  Show All Entities
                </button>
              )}
            </div>
          ) : viewMode === "map" ? (
            <CytoscapeComponent
              key={`${filterMode}-${layoutName}-${egoNode ?? "full"}-${filteredElements.length}`}
              elements={filteredElements as any}
              stylesheet={CY_STYLESHEET as any}
              wheelSensitivity={0.18}
              className="cy-container border border-slate-200 rounded-lg bg-slate-50/40"
              layout={{
                name: layoutName,
                animate: false,
                padding: 36,
              }}
              cy={(cy) => {
                setCyRef(cy);
                cy.off("tap pan layoutstop");
                cy.on("tap", "node", (evt) => {
                  const tappedId = String(evt.target.data("id"));
                  if (selectedInfo?.id === tappedId) {
                    setSelectedInfo(null);
                  } else {
                    selectNodeById(tappedId);
                  }
                });
                cy.on("tap", (evt) => {
                  if (evt.target === cy) {
                    setSelectedInfo(null);
                  }
                });
                bindSafeCyViewport(cy, 36);
              }}
            />
          ) : (
            /* Clean Institutional Detailed Table View */
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2.5">Entity</th>
                    <th className="text-left font-semibold px-3 py-2.5">Type &amp; Details</th>
                    <th className="text-left font-semibold px-3 py-2.5">Connected To</th>
                    <th className="text-right font-semibold px-3 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleNodes.map((node) => {
                    const nbs = neighborLookup.get(node.id) ?? [];
                    const isSelected = selectedInfo?.id === node.id;
                    return (
                      <tr
                        key={node.id}
                        onClick={() => selectNodeById(node.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-navy-50/80" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="px-3 py-2.5 align-top">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 shrink-0 ${
                                node.type === "channel" ? "rounded-sm" : "rounded-full"
                              }`}
                              style={{ backgroundColor: node.color }}
                            />
                            <div>
                              <p className="font-mono font-bold text-slate-900">{node.label}</p>
                              {node.title && node.title.toLowerCase() !== node.raw.toLowerCase() && (
                                <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                  {node.title}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-700">
                              {friendlyEntityType(node.type)}
                            </span>
                            {node.risk_level && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  RISK_BADGE[node.risk_level] ?? RISK_BADGE.LOW
                                }`}
                              >
                                {node.risk_level}
                              </span>
                            )}
                          </div>
                          {node.type === "channel" && node.messages_scanned != null && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {node.messages_scanned} scanned · {node.flagged_count ?? 0} flagged
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <div className="flex flex-wrap gap-1">
                            {nbs.slice(0, 4).map((nb, i) => (
                              <span
                                key={`${nb.label}-${i}`}
                                className="font-mono text-[10.5px] bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded"
                              >
                                {nb.label}
                              </span>
                            ))}
                            {nbs.length > 4 && (
                              <span className="text-[10.5px] text-slate-400 self-center">
                                +{nbs.length - 4} more
                              </span>
                            )}
                            {nbs.length === 0 && (
                              <span className="text-[11px] text-slate-400">No links</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleFocusEgo(node.id);
                              }}
                              className="tm-btn-sm bg-white hover:bg-slate-100 border-slate-300 text-slate-700"
                            >
                              Isolate
                            </button>
                            {node.type === "channel" ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectChannel(stripChannelPrefix(node.raw));
                                }}
                                className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                              >
                                Dossier
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/search?q=${encodeURIComponent(node.raw)}`);
                                }}
                                className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                              >
                                Trace
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Panel: Rich Entity Details & Syndicate Overview */}
        <div className="space-y-4">
          {selectedInfo ? (
            <div className="tm-card p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="tm-label">{friendlyEntityType(selectedInfo.type)}</span>
                    {selectedInfo.risk_level && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          RISK_BADGE[selectedInfo.risk_level] ?? RISK_BADGE.LOW
                        }`}
                      >
                        {selectedInfo.risk_level} RISK
                      </span>
                    )}
                  </div>
                  <h3 className="font-mono text-base font-bold text-slate-900 break-all mt-1">
                    {selectedInfo.label}
                  </h3>
                  {selectedInfo.title &&
                    selectedInfo.title.toLowerCase() !== selectedInfo.raw.toLowerCase() && (
                      <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                        {selectedInfo.title}
                      </p>
                    )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedInfo(null)}
                  className="text-slate-400 hover:text-slate-700 p-1 shrink-0"
                  title="Close details"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Plain-English Intelligence Summary */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-2">
                {selectedInfo.type === "channel" ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-white border border-slate-200 rounded-md py-1.5 px-2">
                        <p className="text-[10px] text-slate-500 uppercase">Scanned</p>
                        <p className="font-bold text-slate-900 tabular-nums">
                          {selectedInfo.messages_scanned ?? "—"}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-md py-1.5 px-2">
                        <p className="text-[10px] text-slate-500 uppercase">Flagged</p>
                        <p className="font-bold text-red-700 tabular-nums">
                          {selectedInfo.flagged_count ?? 0}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-md py-1.5 px-2">
                        <p className="text-[10px] text-slate-500 uppercase">Links</p>
                        <p className="font-bold text-navy-900 tabular-nums">
                          {selectedInfo.neighbors.length}
                        </p>
                      </div>
                    </div>
                    {selectedInfo.top_categories && selectedInfo.top_categories.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {selectedInfo.top_categories.map((c) => (
                          <span
                            key={c}
                            className="text-[10.5px] bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-full"
                          >
                            {formatCategory(c)}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-slate-700 leading-relaxed">
                    {(() => {
                      const chNeighbors = selectedInfo.neighbors.filter((n) => n.type === "channel");
                      if (chNeighbors.length >= 2) {
                        return `High-value bridge identifier: appears across ${chNeighbors.length} Telegram channels (${chNeighbors
                          .slice(0, 3)
                          .map((c) => c.label)
                          .join(", ")}), suggesting shared operation.`;
                      }
                      if (chNeighbors.length === 1) {
                        return `Contact/payment entity extracted from ${chNeighbors[0].label}. Use Trace All Mentions to check older imports and alerts.`;
                      }
                      return `Connected to ${selectedInfo.neighbors.length} entities in the network.`;
                    })()}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                {selectedInfo.type === "channel" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setInspectChannel(stripChannelPrefix(selectedInfo.raw))}
                      className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                    >
                      <FolderOpen size={12} />
                      Open Full Dossier
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setExpanding(true);
                        try {
                          const res = await expandChannelNetwork(
                            stripChannelPrefix(selectedInfo.raw),
                            { max_hops: 2, limit: 20, persist: false, verify: false }
                          );
                          setExpandResult(res);
                        } finally {
                          setExpanding(false);
                        }
                      }}
                      disabled={expanding}
                      className="tm-btn-sm bg-navy-50 hover:bg-navy-100 border-navy-200 text-navy-800"
                    >
                      <Share2 size={12} />
                      {expanding ? "Scanning Links..." : "Discover More Links"}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`/search?q=${encodeURIComponent(selectedInfo.raw)}`)}
                    className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                  >
                    <Search size={12} />
                    Trace All Mentions
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleFocusEgo(selectedInfo.id)}
                  className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                >
                  Isolate This Network
                </button>
              </div>

              {expandResult && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-navy-900">
                    Discovered {expandResult.frontier_count} Linked Channel
                    {expandResult.frontier_count !== 1 ? "s" : ""}
                  </div>
                  {expandResult.frontier.slice(0, 6).map((item) => (
                    <div
                      key={item.username}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => setInspectChannel(stripChannelPrefix(item.username))}
                        className="font-mono text-navy-700 hover:underline truncate"
                      >
                        @{stripChannelPrefix(item.username)}
                      </button>
                      <span className="text-slate-500">
                        {item.hop} hop{item.hop !== 1 ? "s" : ""} away
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Connected Neighbors with Plain-English Reasons */}
              <div>
                <p className="tm-label mb-1.5">
                  Linked Entities ({selectedInfo.neighbors.length})
                </p>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                  {selectedInfo.neighbors.map((n, idx) => (
                    <button
                      key={`${n.id}-${idx}`}
                      type="button"
                      onClick={() => selectNodeById(n.id)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 hover:bg-navy-50 border border-slate-200 text-left text-xs transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900 truncate">{n.label}</p>
                        <p className="text-[10.5px] text-slate-500 truncate">
                          {explainEdgeReason(n.reason)}
                        </p>
                      </div>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                        {n.type === "channel" ? "Channel" : formatIdentType(n.type)}
                      </span>
                    </button>
                  ))}
                  {selectedInfo.neighbors.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      No direct connections visible under the active filter.
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Self-Explaining Overview: Cross-Channel Bridges */
            <div className="tm-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert size={14} className="text-red-700" />
                  <p className="tm-label text-slate-800">
                    Shared Across Channels ({crossChannelLeads.length})
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Contacts appearing across multiple separate Telegram channels are primary syndicate
                links. Click any lead to isolate its full network.
              </p>

              {crossChannelLeads.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-500">
                  No contact bridges span multiple channels yet. Click any node on the map or select
                  a network group below to explore details.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                  {crossChannelLeads.slice(0, 8).map((lead) => (
                    <button
                      key={lead.contact.id}
                      type="button"
                      onClick={() => handleFocusEgo(lead.contact.id)}
                      className="w-full text-left bg-red-50/40 hover:bg-red-50 border border-red-200/80 rounded-lg p-2.5 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 truncate">
                          {lead.contact.label}
                        </span>
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-white border border-red-200 text-red-700 shrink-0">
                          {lead.channels.length} channels
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 truncate">
                        Links: {lead.channels.join(", ")}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Connected Syndicate Groups */}
          <div className="tm-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="tm-label text-slate-800">
                Syndicate Groups ({multiClusters.length})
              </p>
              {singletonsCount > 0 && (
                <span className="text-[11px] text-slate-400">
                  +{singletonsCount} standalone
                </span>
              )}
            </div>

            {multiClusters.length === 0 ? (
              <p className="text-xs text-slate-500">
                No multi-entity clusters formed yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
                {multiClusters.slice(0, 12).map((cl, idx) => {
                  const chMembers = cl.members.filter((m) => m.startsWith("ch:"));
                  const contactMembers = cl.members.filter((m) => !m.startsWith("ch:"));
                  const focusTarget = chMembers[0] ?? cl.members[0];
                  return (
                    <div
                      key={idx}
                      className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">Group #{idx + 1}</span>
                          <span className="text-[11px] text-slate-500 ml-2">
                            {chMembers.length > 0 ? `${chMembers.length} ch · ` : ""}
                            {contactMembers.length} contacts
                          </span>
                        </div>
                        {focusTarget && (
                          <button
                            type="button"
                            onClick={() => handleFocusEgo(focusTarget)}
                            className="text-[11px] font-semibold text-navy-700 hover:underline shrink-0"
                          >
                            Focus Map
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {cl.members.slice(0, 7).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => handleFocusEgo(m)}
                            className={`font-mono text-[11px] border px-1.5 py-0.5 rounded transition-colors truncate max-w-[165px] ${
                              m.startsWith("ch:")
                                ? "bg-navy-50 border-navy-200 text-navy-900 hover:bg-navy-100 font-semibold"
                                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                            title={`Isolate network around ${formatGraphLabel(m)}`}
                          >
                            {formatGraphLabel(m)}
                          </button>
                        ))}
                        {cl.members.length > 7 && (
                          <span className="text-[10.5px] text-slate-400 self-center pl-1">
                            +{cl.members.length - 7} more
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {inspectChannel && (
        <ChannelDetailModal
          usernameOrId={inspectChannel}
          onClose={() => setInspectChannel(null)}
        />
      )}
    </div>
  );
}
