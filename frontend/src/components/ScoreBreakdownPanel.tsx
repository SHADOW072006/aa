import type { RiskEngineBreakdown } from "../api/client";
import { formatDateTime } from "../utils/formatters";
import RiskBreakdownCard from "./RiskBreakdownCard";

export interface ScoreBreakdownData {
  composite_score: number;
  max_message_score: number;
  high_confidence_message_count: number;
  distinct_incident_count: number;
  recency_weight: number;
  identifier_density: number;
  valid_pivot_count: number;
  analyst_confirmation_signal: number;
  scored_at?: string;
}

interface ScoreBreakdownPanelProps {
  score: ScoreBreakdownData | null;
  loading?: boolean;
  topRiskEngine?: RiskEngineBreakdown | null;
}

function compositeColor(pct: number): string {
  if (pct >= 70) return "text-red-700";
  if (pct >= 40) return "text-amber-700";
  return "text-emerald-700";
}

function compositeBg(pct: number): string {
  if (pct >= 70) return "bg-red-50 border-red-200";
  if (pct >= 40) return "bg-amber-50 border-amber-200";
  return "bg-emerald-50 border-emerald-200";
}

function compositeLabel(pct: number): string {
  if (pct >= 70) return "High Risk";
  if (pct >= 40) return "Medium Risk";
  return "Low Risk";
}

function compositeBadgeStyle(pct: number): string {
  if (pct >= 70) return "bg-red-100 text-red-800 border border-red-300";
  if (pct >= 40) return "bg-amber-100 text-amber-800 border border-amber-300";
  return "bg-emerald-100 text-emerald-800 border border-emerald-300";
}

interface BreakdownRow {
  label: string;
  hint: string;
  value: string;
  barPct?: number;
}

export default function ScoreBreakdownPanel({
  score,
  loading,
  topRiskEngine,
}: ScoreBreakdownPanelProps) {
  if (loading) {
    return (
      <div className="tm-card p-5 animate-pulse">
        <div className="h-3.5 bg-slate-200 rounded w-1/3 mb-4" />
        <div className="h-16 bg-slate-100 rounded-lg w-full mb-5" />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex justify-between py-2.5 border-b border-slate-100">
            <div className="h-3 bg-slate-200 rounded w-1/3" />
            <div className="h-3 bg-slate-200 rounded w-1/6" />
          </div>
        ))}
      </div>
    );
  }

  if (score === null) {
    return (
      <div className="tm-card p-6 flex items-center justify-center min-h-[140px]">
        <p className="text-sm text-slate-500">No composite threat score breakdown available yet.</p>
      </div>
    );
  }

  const pct = Math.round(score.composite_score * 100 * 10) / 10;

  const rows: BreakdownRow[] = [
    {
      label: "Max Message Score",
      hint: "Highest individual flagged intercept score",
      value: score.max_message_score.toFixed(2),
      barPct: Math.min(100, Math.max(0, score.max_message_score * 100)),
    },
    {
      label: "High Confidence Messages",
      hint: "Messages crossing high-confidence threat threshold",
      value: String(Math.round(score.high_confidence_message_count)),
    },
    {
      label: "Distinct Incident Tiers",
      hint: "Separate offending bursts / crime clusters observed",
      value: String(Math.round(score.distinct_incident_count)),
    },
    {
      label: "Recency Weight",
      hint: "Temporal decay weighting from recent activity",
      value: score.recency_weight.toFixed(2),
      barPct: Math.min(100, Math.max(0, score.recency_weight * 100)),
    },
    {
      label: "Identifier Density",
      hint: "Proportion of posts containing actionable phones/UPIs/handles",
      value: score.identifier_density.toFixed(2),
      barPct: Math.min(100, Math.max(0, score.identifier_density * 100)),
    },
    {
      label: "Valid Pivots",
      hint: "Analyst-approved or corroborated pivot links",
      value: String(Math.round(score.valid_pivot_count)),
    },
    {
      label: "Analyst Signal",
      hint: "Adjustment from confirmed threats vs false positives",
      value: score.analyst_confirmation_signal.toFixed(2),
    },
  ];

  return (
    <div className="tm-card p-5">
      <p className="tm-label mb-3">Threat Score Breakdown</p>

      <div className={`rounded-xl border p-4 mb-5 flex items-center justify-between ${compositeBg(pct)}`}>
        <div>
          <p className="text-xs font-medium text-slate-600 mb-0.5">Composite Score</p>
          <p className={`text-3xl font-bold font-mono tabular-nums ${compositeColor(pct)}`}>
            {pct.toFixed(1)}%
          </p>
          <p className="text-[11px] font-mono text-slate-600 mt-0.5">
            Peak intercept: {(score.max_message_score * 30).toFixed(2)} / 30.00 pts
          </p>
        </div>
        <span className={`text-xs font-semibold px-3 py-1 rounded-full ${compositeBadgeStyle(pct)}`}>
          {compositeLabel(pct)}
        </span>
      </div>

      {topRiskEngine && (
        <div className="mb-5">
          <RiskBreakdownCard breakdown={topRiskEngine} compact />
        </div>
      )}

      <div className="divide-y divide-slate-100">
        {rows.map(({ label, hint, value, barPct }) => (
          <div key={label} className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-700">{label}</div>
              <div className="text-[11px] text-slate-400">{hint}</div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {barPct !== undefined && (
                <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                  <div
                    className="h-full bg-navy-700 rounded-full"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              )}
              <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums w-12 text-right">
                {value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {score.scored_at && (
        <p className="text-xs text-slate-400 mt-4 pt-3 border-t border-slate-100">
          Evaluated {formatDateTime(score.scored_at)}
        </p>
      )}
    </div>
  );
}
