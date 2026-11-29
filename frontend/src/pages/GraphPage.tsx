import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core } from "cytoscape";
import {
  FolderOpen,
  Maximize2,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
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
  formatEnumLabel,
  formatGraphLabel,
  formatIdentType,
  stripChannelPrefix,
} from "../utils/formatters";

interface ClusterSummary {
  size: number;
  members: string[];
}

interface SelectedNodeInfo {
  id: string;
  label: string;
  raw: string;
  type: string;
  degree: number;
  neighbors: Array<{ id: string; label: string; type: string; reason: string }>;
}

const NODE_COLORS = {
  channel: "#16325b",
  phone: "#dc2626",
  upi: "#ea580c",
  handle: "#6d28d9",
  wallet: "#0284c7",
  site: "#0d9488",
  other: "#64748b",
};

const CY_STYLESHEET = [
  {
    selector: "node",
    style: {
      label: "data(displayLabel)",
      "background-color": "data(color)",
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
      shape: "round-rectangle",
      width: 30,
      height: 24,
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
    selector: "node:selected",
    style: {
      "border-width": 3,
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
      opacity: 0.85,
    },
  },
  {
    selector: 'edge[reason *= "shared_identifier"]',
    style: {
      "line-color": "#f87171",
      width: 2.2,
    },
  },
  {
    selector: 'edge[reason *= "forwarded_from"]',
    style: {
      "line-color": "#8b5cf6",
      width: 2,
    },
  },
  {
    selector: 'edge[reason *= "near_duplicate"]',
    style: {
      "line-color": "#f59e0b",
      "line-style": "dashed",
      width: 2,
    },
  },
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
  const [layoutName, setLayoutName] = useState<"cose" | "concentric" | "circle" | "breadthfirst">(
    "cose"
  );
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

  const handleFocusEgo = async (nodeId: string) => {
    setLoading(true);
    setEgoNode(nodeId);
    try {
      const g = await fetchEgoGraph(nodeId, 2);
      setGraphData(g);
      setSelectedInfo(null);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Normalise display labels (`ch:foo` -> `@foo`) and filter by mode + search
  const filteredElements = useMemo(() => {
    if (!graphData) return [];

    const nodes = graphData.elements.filter((el) => !el.data.source);
    const edges = graphData.elements.filter((el) => Boolean(el.data.source));

    const term = searchTerm.trim().toLowerCase();
    const visibleNodeIds = new Set<string>();

    // Determine multi-node connected components if filtering to syndicate mode
    const degMap = new Map<string, number>();
    for (const e of edges) {
      const s = String(e.data.source);
      const t = String(e.data.target);
      degMap.set(s, (degMap.get(s) ?? 0) + 1);
      degMap.set(t, (degMap.get(t) ?? 0) + 1);
    }

    for (const n of nodes) {
      const id = String(n.data.id ?? "");
      const typ = String(n.data.type ?? "");
      const lbl = formatGraphLabel(String(n.data.label ?? id), typ);
      if (filterMode === "channels" && typ !== "channel") continue;
      if (filterMode === "actors" && typ === "channel") continue;
      if (filterMode === "syndicate" && !term && !egoNode && (degMap.get(id) ?? 0) === 0) {
        continue;
      }
      if (term) {
        const hay = `${id} ${lbl} ${String(n.data.raw ?? "")}`.toLowerCase();
        if (!hay.includes(term)) continue;
      }
      visibleNodeIds.add(id);
    }

    // If searching with matches, also pull immediate neighbors so context isn't cut off
    if (term) {
      const extra = new Set<string>();
      for (const e of edges) {
        const s = String(e.data.source);
        const t = String(e.data.target);
        if (visibleNodeIds.has(s)) extra.add(t);
        if (visibleNodeIds.has(t)) extra.add(s);
      }
      extra.forEach((id) => visibleNodeIds.add(id));
    }

    const mappedNodes = nodes
      .filter((n) => visibleNodeIds.has(String(n.data.id)))
      .map((n) => {
        const typ = String(n.data.type ?? "");
        const displayLabel = formatGraphLabel(String(n.data.label ?? n.data.id ?? ""), typ);
        return {
          data: {
            ...n.data,
            displayLabel,
          },
        };
      });

    const mappedEdges = edges.filter(
      (e) =>
        visibleNodeIds.has(String(e.data.source)) && visibleNodeIds.has(String(e.data.target))
    );

    return [...mappedNodes, ...mappedEdges];
  }, [graphData, filterMode, searchTerm, egoNode]);

  const handleSelectNode = (nodeId: string) => {
    if (!graphData) return;
    const nodeEl = graphData.elements.find((el) => !el.data.source && el.data.id === nodeId);
    if (!nodeEl) return;

    const neighbors: SelectedNodeInfo["neighbors"] = [];
    for (const el of graphData.elements) {
      if (!el.data.source) continue;
      const src = String(el.data.source);
      const tgt = String(el.data.target);
      if (src !== nodeId && tgt !== nodeId) continue;
      const otherId = src === nodeId ? tgt : src;
      const other = graphData.elements.find((n) => !n.data.source && n.data.id === otherId);
      if (!other) continue;
      const typ = String(other.data.type ?? "unknown");
      neighbors.push({
        id: otherId,
        label: formatGraphLabel(String(other.data.label ?? otherId), typ),
        type: typ,
        reason: String(el.data.reason ?? "linked"),
      });
    }

    const typ = String(nodeEl.data.type ?? "unknown");
    setSelectedInfo({
      id: nodeId,
      label: formatGraphLabel(String(nodeEl.data.label ?? nodeId), typ),
      raw: String(nodeEl.data.raw ?? nodeId),
      type: typ,
      degree: Number(nodeEl.data.degree ?? neighbors.length),
      neighbors,
    });
    setExpandResult(null);
  };

  const multiClusters = useMemo(() => clusters.filter((c) => c.size > 1), [clusters]);
  const singletonsCount = Math.max(0, clusters.length - multiClusters.length);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        section="Network Intelligence"
        title="Syndicate Entity Graph"
        description="Visualize shared contacts, forwarded supply chains, and near-duplicate messaging clusters across Telegram channels."
        icon={Network}
        actions={
          <div className="flex items-center gap-2">
            {egoNode && (
              <button
                type="button"
                onClick={loadFull}
                className="tm-btn-secondary text-xs"
              >
                <RotateCcw size={13} />
                Exit Ego View
              </button>
            )}
            <button
              type="button"
              onClick={loadFull}
              disabled={loading}
              className="tm-btn-secondary text-xs"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              Reload Graph
            </button>
          </div>
        }
      />

      {/* Filter & Legend Bar */}
      <div className="tm-card p-4 mb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-slate-100 rounded-lg p-1 gap-1 flex-wrap">
            {(
              [
                ["syndicate", "Syndicate Links"],
                ["all", "All Nodes"],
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

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Find node or @channel..."
                className="tm-input pl-8 py-1.5 text-xs w-52"
              />
            </div>

            <select
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value as typeof layoutName)}
              className="tm-select text-xs py-1.5"
              title="Graph layout algorithm"
            >
              <option value="cose">Force-Directed (COSE)</option>
              <option value="concentric">Concentric Rings</option>
              <option value="circle">Circular</option>
              <option value="breadthfirst">Hierarchy</option>
            </select>

            <button
              type="button"
              onClick={() => cyRef?.fit(undefined, 32)}
              className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
              title="Fit canvas to viewport"
            >
              <Maximize2 size={13} />
              Fit
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-600 font-medium">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-navy-800" /> Channel
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Phone
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600" /> UPI
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-700" /> Handle
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Crypto Wallet
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-red-400" /> Shared Contact
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-violet-500" /> Forwarded
            </span>
          </div>

          {graphData && (
            <div className="flex items-center gap-4 text-slate-500 tabular-nums">
              <span>
                Nodes: <strong className="text-slate-900">{graphData.node_count}</strong>
              </span>
              <span>
                Edges: <strong className="text-slate-900">{graphData.edge_count}</strong>
              </span>
              <span>
                Syndicates: <strong className="text-slate-900">{multiClusters.length}</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Canvas + Inspector / Clusters */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 tm-card p-3 overflow-hidden">
          {loading ? (
            <div className="cy-container flex items-center justify-center text-slate-500 text-sm">
              Building entity graph...
            </div>
          ) : filteredElements.length === 0 ? (
            <div className="cy-container flex flex-col items-center justify-center text-center px-6">
              <Network size={28} className="text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                No graph nodes match the active filter
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Switch to &ldquo;All Nodes&rdquo; or run a scan / dataset import to extract linked
                channels and shared identifiers.
              </p>
            </div>
          ) : (
            <CytoscapeComponent
              key={`${filterMode}-${layoutName}-${egoNode ?? "full"}-${filteredElements.length}`}
              elements={filteredElements as any}
              stylesheet={CY_STYLESHEET as any}
              className="cy-container border border-slate-200"
              layout={{
                name: layoutName,
                animate: false,
                padding: 32,
              }}
              cy={(cy) => {
                setCyRef(cy);
                cy.removeAllListeners();
                cy.on("tap", "node", (evt) => {
                  handleSelectNode(String(evt.target.data("id")));
                });
                cy.one("layoutstop", () => {
                  cy.fit(undefined, 32);
                });
              }}
            />
          )}
        </div>

        {/* Right Inspector & Clusters */}
        <div className="space-y-4">
          {selectedInfo ? (
            <div className="tm-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="tm-label">Selected Entity</p>
                  <h3 className="font-mono text-sm font-bold text-slate-900 truncate mt-0.5">
                    {selectedInfo.label}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatIdentType(selectedInfo.type)} · {selectedInfo.neighbors.length} visible
                    connection{selectedInfo.neighbors.length !== 1 ? "s" : ""} (degree{" "}
                    {selectedInfo.degree})
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedInfo.type === "channel" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setInspectChannel(stripChannelPrefix(selectedInfo.raw))}
                      className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                    >
                      <FolderOpen size={12} />
                      Open Dossier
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
                      {expanding ? "Expanding..." : "Grow BFS"}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/search?q=${encodeURIComponent(selectedInfo.raw)}`)
                    }
                    className="tm-btn-sm bg-navy-800 hover:bg-navy-900 border-navy-900 text-white"
                  >
                    <Search size={12} />
                    Trace Identifier
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleFocusEgo(selectedInfo.id)}
                  className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                >
                  Ego Subgraph
                </button>
              </div>

              {expandResult && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-navy-900">
                    BFS Expansion: {expandResult.frontier_count} channel
                    {expandResult.frontier_count !== 1 ? "s" : ""} found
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
                      <span className="text-slate-500">hop {item.hop}</span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <p className="tm-label mb-1.5">Connected Neighbors</p>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {selectedInfo.neighbors.map((n, idx) => (
                    <button
                      key={`${n.id}-${idx}`}
                      type="button"
                      onClick={() => handleSelectNode(n.id)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-navy-50 border border-slate-200 text-left text-xs transition-colors"
                    >
                      <span className="font-mono text-slate-800 truncate">{n.label}</span>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {formatEnumLabel(n.reason)}
                      </span>
                    </button>
                  ))}
                  {selectedInfo.neighbors.length === 0 && (
                    <p className="text-xs text-slate-400 italic">No neighbors in current view.</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="tm-card p-4 text-xs text-slate-500">
              <p className="tm-label mb-1">Entity Inspector</p>
              <p>
                Click any node in the graph to inspect connections, open a channel dossier, trace an
                identifier, or expand the syndicate network.
              </p>
            </div>
          )}

          {/* Syndicate Clusters */}
          <div className="tm-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="tm-label">Syndicate Clusters ({multiClusters.length})</p>
              {singletonsCount > 0 && (
                <span className="text-[11px] text-slate-400">
                  +{singletonsCount} isolated nodes
                </span>
              )}
            </div>

            {multiClusters.length === 0 ? (
              <p className="text-xs text-slate-500">
                No multi-node connected clusters formed yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
                {multiClusters.slice(0, 14).map((cl, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">Cluster #{idx + 1}</span>
                      <span className="font-mono text-[11px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-600">
                        {cl.size} nodes
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {cl.members.slice(0, 8).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleFocusEgo(m)}
                          className="font-mono text-[11px] bg-white hover:bg-navy-50 border border-slate-200 hover:border-navy-300 text-slate-700 hover:text-navy-900 px-1.5 py-0.5 rounded transition-colors truncate max-w-[160px]"
                          title={`Focus ego graph on ${formatGraphLabel(m)}`}
                        >
                          {formatGraphLabel(m)}
                        </button>
                      ))}
                      {cl.members.length > 8 && (
                        <span className="text-[10px] text-slate-400 self-center pl-1">
                          +{cl.members.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                ))}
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
