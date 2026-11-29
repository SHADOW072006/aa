import { useMemo, useState } from "react";
import { format } from "date-fns";
import { BarChart3 } from "lucide-react";

export interface AnalyticsDayPoint {
  day: Date;
  total: number;
  high: number;
  avgScorePct: number;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  let d = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C${cx.toFixed(2)},${p0.y.toFixed(2)} ${cx.toFixed(2)},${p1.y.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`;
  }
  return d;
}

export default function ThreatAnalyticsChart({
  days,
  rangeLabel,
}: {
  days: AnalyticsDayPoint[];
  rangeLabel: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const W = 420;
  const H = 180;
  const PAD_L = 32;
  const PAD_R = 18;
  const PAD_T = 12;
  const PAD_B = 26;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const maxAlerts = Math.max(4, ...days.map((d) => d.total));

  const { scorePts, alertPts, scorePath, alertPath, scoreArea, alertArea } = useMemo(() => {
    const n = Math.max(1, days.length - 1);
    const sPts = days.map((d, i) => ({
      x: PAD_L + (days.length === 1 ? plotW / 2 : (i / n) * plotW),
      y: PAD_T + plotH - (Math.min(100, d.avgScorePct) / 100) * plotH,
    }));
    const aPts = days.map((d, i) => ({
      x: PAD_L + (days.length === 1 ? plotW / 2 : (i / n) * plotW),
      y: PAD_T + plotH - (d.total / maxAlerts) * plotH * 0.85,
    }));

    const sPath = smoothPath(sPts);
    const aPath = smoothPath(aPts);
    const baseY = PAD_T + plotH;
    const sArea = sPts.length
      ? `${sPath} L${sPts[sPts.length - 1].x.toFixed(2)},${baseY} L${sPts[0].x.toFixed(2)},${baseY} Z`
      : "";
    const aArea = aPts.length
      ? `${aPath} L${aPts[aPts.length - 1].x.toFixed(2)},${baseY} L${aPts[0].x.toFixed(2)},${baseY} Z`
      : "";

    return {
      scorePts: sPts,
      alertPts: aPts,
      scorePath: sPath,
      alertPath: aPath,
      scoreArea: sArea,
      alertArea: aArea,
    };
  }, [days, maxAlerts, plotW, plotH]);

  const hoveredDay = hoverIdx !== null ? days[hoverIdx] : null;
  const labelIndices = useMemo(() => {
    if (days.length <= 7) return days.map((_, i) => i);
    return Array.from(
      new Set([0, 1, 2, 3, 4, 5].map((k) => Math.round((k / 5) * (days.length - 1))))
    );
  }, [days]);

  return (
    <div className="tm-card p-5 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
        <div className="flex items-center gap-2">
          <BarChart3 size={16} className="text-navy-800" />
          <h2 className="text-sm font-bold text-slate-900">Threat Analytics</h2>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-full bg-navy-800 inline-block" /> Risk Score
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Alerts
          </span>
          <span className="text-[11px] text-slate-400 border border-slate-200 rounded-md px-2 py-0.5 bg-slate-50">
            {rangeLabel}
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-500 h-5 mb-1">
        {hoveredDay ? (
          <>
            <strong className="text-slate-800">{format(hoveredDay.day, "EEE d MMM")}</strong> ·{" "}
            <span className="text-amber-700 font-medium">{hoveredDay.total} alert{hoveredDay.total === 1 ? "" : "s"}</span> ·{" "}
            <span className="text-navy-800 font-medium">
              Avg risk {hoveredDay.total ? `${hoveredDay.avgScorePct.toFixed(0)}%` : "0%"}
            </span>
          </>
        ) : (
          "Daily flagged volume and average classifier threat score"
        )}
      </p>

      <div className="flex-1 min-h-[195px]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="tmNavyArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16325b" stopOpacity="0.20" />
              <stop offset="100%" stopColor="#16325b" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="tmAmberArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid */}
          {[0, 25, 50, 75, 100].map((v) => {
            const y = PAD_T + plotH - (v / 100) * plotH;
            return (
              <g key={v}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={v === 0 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {v}
                </text>
              </g>
            );
          })}

          {/* Shaded Areas */}
          {scoreArea && <path d={scoreArea} fill="url(#tmNavyArea)" />}
          {alertArea && <path d={alertArea} fill="url(#tmAmberArea)" />}

          {/* Curves */}
          {scorePath && (
            <path d={scorePath} fill="none" stroke="#16325b" strokeWidth="2.2" strokeLinecap="round" />
          )}
          {alertPath && (
            <path d={alertPath} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" />
          )}

          {/* Hover Vertical Guide */}
          {hoverIdx !== null && scorePts[hoverIdx] && (
            <line
              x1={scorePts[hoverIdx].x}
              y1={PAD_T}
              x2={scorePts[hoverIdx].x}
              y2={PAD_T + plotH}
              stroke="#94a3b8"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {/* Points + Invisible Hover Hit Zones */}
          {days.map((_, i) => {
            const sp = scorePts[i];
            const ap = alertPts[i];
            const hitW = plotW / Math.max(1, days.length);
            return (
              <g key={i}>
                <circle
                  cx={sp.x}
                  cy={sp.y}
                  r={hoverIdx === i ? 4.5 : 2.8}
                  fill="#16325b"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <circle
                  cx={ap.x}
                  cy={ap.y}
                  r={hoverIdx === i ? 4.5 : 2.8}
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <rect
                  x={sp.x - hitW / 2}
                  y={PAD_T}
                  width={Math.max(10, hitW)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              </g>
            );
          })}

          {/* X-axis Labels */}
          {labelIndices.map((idx) => (
            <text
              key={idx}
              x={scorePts[idx]?.x ?? PAD_L}
              y={H - 6}
              textAnchor="middle"
              fill="#64748b"
              fontSize="9.5"
            >
              {format(days[idx].day, "d MMM")}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
