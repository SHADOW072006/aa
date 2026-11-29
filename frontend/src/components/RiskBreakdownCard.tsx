import type { RiskEngineBreakdown } from "../api/client";

const TIER_PILL: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800 border-red-300",
  HIGH: "bg-red-50 text-red-700 border-red-200",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
};

const MODULE_BAR: Record<string, string> = {
  A: "bg-navy-800",
  B: "bg-indigo-600",
  C: "bg-orange-600",
  D: "bg-red-600",
  E: "bg-teal-600",
};

export default function RiskBreakdownCard({
  breakdown,
  compact = false,
}: {
  breakdown?: RiskEngineBreakdown | null;
  compact?: boolean;
}) {
  if (!breakdown || !breakdown.subcategories) return null;

  const order: Array<"A" | "B" | "C" | "D" | "E"> = ["A", "B", "C", "D", "E"];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div>
          <p className="tm-label">30-Point Risk Engine Score</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {breakdown.active_subcategories} of 5 sub-categories active
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
            {breakdown.total_points.toFixed(2)} / {breakdown.max_points.toFixed(0)} pts
          </span>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            ({breakdown.percentage.toFixed(1)}%)
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              TIER_PILL[breakdown.tier] ?? TIER_PILL.LOW
            }`}
          >
            {breakdown.tier}
          </span>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${compact ? "md:grid-cols-2" : ""} gap-2.5`}>
        {order.map((code) => {
          const sub = breakdown.subcategories[code];
          if (!sub) return null;
          const pct = sub.max > 0 ? Math.min(100, Math.round((sub.score / sub.max) * 100)) : 0;
          const matchedChecks = (sub.checks ?? []).filter((c) => c.matched);

          return (
            <div
              key={code}
              className="bg-slate-50/70 border border-slate-200/80 rounded-lg p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 truncate">
                  {code}. {sub.label}
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                  {sub.score.toFixed(2)} / {sub.max.toFixed(2)}
                </span>
              </div>

              <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${MODULE_BAR[code] ?? "bg-navy-700"}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              {matchedChecks.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {matchedChecks.map((chk) => {
                    const isNeg = chk.points < 0;
                    return (
                      <span
                        key={chk.key}
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                          isNeg
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                        title={chk.detail || chk.label}
                      >
                        {chk.label}{" "}
                        <span className="font-mono font-semibold">
                          {chk.points > 0 ? `+${chk.points.toFixed(2)}` : chk.points.toFixed(2)}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10px] text-slate-400">No triggers in this sub-category</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
