import { useMemo, useState } from "react";
import { MapPin } from "lucide-react";
import type { Alert } from "../api/client";
import { formatCategory } from "../utils/formatters";

interface RegionStat {
  region: string;
  count: number;
  pct: number;
  x: number;
  y: number;
  color: string;
}

const REGION_CATALOG: Array<{
  region: string;
  patterns: RegExp;
  x: number;
  y: number;
}> = [
  { region: "Delhi NCR", patterns: /\b(delhi|new delhi|ncr|noida|gurgaon|gurugram)\b/i, x: 112, y: 88 },
  { region: "Rajasthan", patterns: /\b(rajasthan|jaipur|jodhpur|udaipur|kota)\b/i, x: 78, y: 116 },
  { region: "Uttar Pradesh", patterns: /\b(uttar pradesh|lucknow|kanpur|varanasi|agra|up\b|u\.p\.)/i, x: 146, y: 108 },
  { region: "Bihar", patterns: /\b(bihar|patna|gaya|muzaffarpur)\b/i, x: 186, y: 118 },
  { region: "Maharashtra", patterns: /\b(maharashtra|mumbai|pune|nagpur|thane|nashik)\b/i, x: 84, y: 174 },
  { region: "Gujarat", patterns: /\b(gujarat|ahmedabad|surat|vadodara|rajkot)\b/i, x: 56, y: 144 },
  { region: "Karnataka", patterns: /\b(karnataka|bengaluru|bangalore|mysuru)\b/i, x: 95, y: 224 },
  { region: "West Bengal", patterns: /\b(west bengal|kolkata|calcutta|siliguri)\b/i, x: 204, y: 140 },
  { region: "Telangana", patterns: /\b(telangana|hyderabad)\b/i, x: 122, y: 194 },
  { region: "Tamil Nadu", patterns: /\b(tamil nadu|chennai|madras|coimbatore)\b/i, x: 118, y: 256 },
  { region: "Punjab / Haryana", patterns: /\b(punjab|chandigarh|ludhiana|amritsar|haryana|rohtak)\b/i, x: 96, y: 68 },
  { region: "Madhya Pradesh", patterns: /\b(madhya pradesh|bhopal|indore|gwalior)\b/i, x: 116, y: 140 },
];

const DOT_PALETTE = ["#16325b", "#d97706", "#059669", "#64748b", "#244f9e", "#dc2626"];

export default function IndiaGeoMap({
  alerts,
  topCategories,
  onSelectRegion,
}: {
  alerts: Alert[];
  topCategories: Array<{ category: string; count: number }>;
  onSelectRegion?: (region: string) => void;
}) {
  const [view, setView] = useState<"map" | "list">("map");
  const [hovered, setHovered] = useState<string | null>(null);

  const regions = useMemo<RegionStat[]>(() => {
    const counts = new Map<string, number>();
    for (const a of alerts) {
      const locTexts = a.message.identifiers
        .filter((i) => i.type === "location")
        .map((i) => `${i.value} ${i.normalised}`)
        .join(" ");
      const fullText = `${locTexts} ${a.message.text ?? ""} ${a.message.ocr_text ?? ""}`;
      for (const r of REGION_CATALOG) {
        if (r.patterns.test(fullText)) {
          counts.set(r.region, (counts.get(r.region) ?? 0) + 1);
        }
      }
    }
    const total = Array.from(counts.values()).reduce((s, n) => s + n, 0);
    if (!total) return [];
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([region, count], idx) => {
        const meta = REGION_CATALOG.find((r) => r.region === region)!;
        return {
          region,
          count,
          pct: Math.round((count / total) * 100),
          x: meta.x,
          y: meta.y,
          color: DOT_PALETTE[idx % DOT_PALETTE.length],
        };
      });
  }, [alerts]);

  return (
    <div className="tm-card p-5 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin size={16} className="text-navy-800 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900 truncate">Geographic Insights</h2>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setView("map")}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              view === "map" ? "bg-navy-800 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Map
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              view === "list" ? "bg-navy-800 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            List
          </button>
        </div>
      </div>

      {view === "map" ? (
        <div className="flex-1 flex items-center gap-3 min-h-[210px]">
          {/* India SVG Silhouette */}
          <div className="w-[54%] h-[215px] flex items-center justify-center relative">
            <svg viewBox="0 0 280 295" className="w-full h-full" aria-label="India Geographic Insights Map">
              {/* Recognisable simplified India silhouette */}
              <path
                d="M112 14 L132 18 L142 30 L138 44 L152 54 L148 68 L168 78 L194 94 L216 98 L234 90 L254 96 L264 110 L252 124 L244 142 L232 134 L222 126 L210 132 L212 152 L198 164 L182 174 L166 196 L152 214 L138 236 L128 262 L118 282 L106 276 L98 256 L88 232 L78 208 L68 182 L64 162 L46 154 L36 140 L48 128 L58 122 L52 104 L68 88 L80 68 L84 48 L96 34 L102 20 Z"
                fill="#e8eef7"
                stroke="#cbd5e1"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              {/* Subtle internal grid lines */}
              <path
                d="M84 96 L186 106 M74 144 L198 148 M84 186 L166 188 M118 68 L116 250"
                stroke="#dbe4f0"
                strokeWidth="0.9"
                strokeDasharray="3 3"
              />
              {regions.map((r) => {
                const isHov = hovered === r.region;
                return (
                  <g
                    key={r.region}
                    className="cursor-pointer"
                    onMouseEnter={() => setHovered(r.region)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelectRegion?.(r.region)}
                  >
                    <circle
                      cx={r.x}
                      cy={r.y}
                      r={isHov ? 11 : 8}
                      fill={r.color}
                      fillOpacity={0.2}
                    />
                    <circle
                      cx={r.x}
                      cy={r.y}
                      r={isHov ? 5.5 : 4.2}
                      fill={r.color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    {isHov && (
                      <g transform={`translate(${Math.min(185, Math.max(8, r.x - 36))}, ${Math.max(12, r.y - 24)})`}>
                        <rect width="84" height="18" rx="4" fill="#0f2442" />
                        <text
                          x="42"
                          y="12"
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="8.5"
                          fontWeight="600"
                        >
                          {r.region}: {r.pct}%
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right Legend / Stats */}
          <div className="flex-1 min-w-0 space-y-2.5">
            {regions.length > 0 ? (
              regions.slice(0, 4).map((r) => (
                <button
                  key={r.region}
                  type="button"
                  onMouseEnter={() => setHovered(r.region)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelectRegion?.(r.region)}
                  className="w-full flex items-start gap-2.5 text-left group"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                    style={{ backgroundColor: r.color }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 group-hover:text-navy-800 truncate">
                      {r.region}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {r.pct}% <span className="text-[11px] text-slate-400">({r.count})</span>
                    </p>
                  </div>
                </button>
              ))
            ) : (
              <div className="text-xs text-slate-400 leading-relaxed">
                <p className="font-medium text-slate-600 mb-1">No location mentions yet</p>
                Locations extracted from flagged posts (e.g. Delhi, Rajasthan, UP, Bihar) appear here automatically.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2 min-h-[210px] pt-1">
          {regions.length > 0 ? (
            regions.map((r) => (
              <div
                key={r.region}
                className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/70"
              >
                <span className="flex items-center gap-2 font-medium text-slate-800">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.region}
                </span>
                <span className="font-mono font-semibold text-slate-700">
                  {r.count} ({r.pct}%)
                </span>
              </div>
            ))
          ) : topCategories.length > 0 ? (
            topCategories.slice(0, 5).map((c) => (
              <div
                key={c.category}
                className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/70"
              >
                <span className="font-medium text-slate-800">{formatCategory(c.category)}</span>
                <span className="font-mono font-semibold text-navy-800">{c.count} posts</span>
              </div>
            ))
          ) : (
            <div className="text-xs text-slate-400 text-center py-12">No regional data available.</div>
          )}
        </div>
      )}
    </div>
  );
}
