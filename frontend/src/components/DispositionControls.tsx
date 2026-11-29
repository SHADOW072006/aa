import { useState, useCallback } from "react";
import { Loader2 } from "lucide-react";
import { setAlertDisposition } from "../api/client";
import { setEvidenceDisposition } from "../api/evidence";

interface DispositionControlsProps {
  targetType: "alert" | "evidence";
  targetId: number;
  currentDisposition: string | null;
  onDispositionSet: (newDisposition: string) => void;
}

const DISPOSITION_OPTIONS = [
  { value: "confirmed_threat", label: "Confirmed Threat" },
  { value: "false_positive", label: "False Positive" },
  { value: "needs_review", label: "Needs Review" },
  { value: "escalated", label: "Escalated" },
] as const;

export const DISPOSITION_BADGE: Record<string, string> = {
  confirmed_threat: "bg-red-50 text-red-700 border border-red-200",
  false_positive: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  needs_review: "bg-amber-50 text-amber-700 border border-amber-200",
  escalated: "bg-indigo-50 text-indigo-700 border border-indigo-200",
};

export function formatDispositionLabel(value: string): string {
  return (
    DISPOSITION_OPTIONS.find((o) => o.value === value)?.label ??
    value
      .replace(/_/g, " ")
      .replace(/\b\w/g, (m) => m.toUpperCase())
  );
}

export default function DispositionControls({
  targetType,
  targetId,
  currentDisposition,
  onDispositionSet,
}: DispositionControlsProps) {
  const [selected, setSelected] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [changedBy, setChangedBy] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = useCallback(async () => {
    if (!selected) return;

    setLoading(true);
    setError(null);

    try {
      const payload = {
        disposition: selected,
        notes: notes.trim() || undefined,
        changed_by: changedBy.trim() || "analyst",
      };

      if (targetType === "alert") {
        await setAlertDisposition(targetId, payload);
      } else {
        await setEvidenceDisposition(targetId, payload);
      }

      onDispositionSet(selected);
      setSelected("");
      setNotes("");
      setChangedBy("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save disposition.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [selected, notes, changedBy, targetType, targetId, onDispositionSet]);

  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3.5">
      {currentDisposition && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Current disposition:</span>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
              DISPOSITION_BADGE[currentDisposition] ??
              "bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            {formatDispositionLabel(currentDisposition)}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs text-slate-600 font-medium">Disposition</label>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={loading}
            className="tm-select w-full py-2"
          >
            <option value="">Select disposition...</option>
            {DISPOSITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs text-slate-600 font-medium">Reviewed by</label>
          <input
            type="text"
            value={changedBy}
            onChange={(e) => setChangedBy(e.target.value)}
            disabled={loading}
            placeholder="Analyst name (default: analyst)"
            className="tm-input w-full"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-xs text-slate-600 font-medium">
          Analyst Notes <span className="text-slate-400 font-normal">(optional)</span>
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={loading}
          rows={2}
          placeholder="Add investigative context or triage rationale..."
          className="tm-input w-full resize-none"
        />
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={loading || !selected}
          className="tm-btn-primary text-xs px-4 py-2"
        >
          {loading ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Saving...
            </>
          ) : (
            "Save Disposition"
          )}
        </button>
      </div>
    </div>
  );
}
