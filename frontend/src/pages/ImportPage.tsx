import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { importCSV, importJSON, validateImportFile } from "../api/client";
import PageHeader from "../components/PageHeader";
import { formatCategory } from "../utils/formatters";

interface ImportResult {
  batch_id?: number | null;
  imported: number;
  duplicates: number;
  flagged: number;
  errors: number;
  timestamps_unparsed?: number;
  timestamps_missing?: number;
}

interface ValidationPreview {
  total_rows?: number;
  channels?: Record<string, number>;
  timestamps?: {
    missing: number;
    parsed: number;
    epoch: number;
    unparsed: number;
  };
  classification?: {
    flagged: number;
    by_risk: Record<string, number>;
    by_category: Record<string, number>;
  };
  identifiers?: {
    total: number;
    distinct: number;
    shared_across_channels: number;
  };
  media_rows?: number;
  sample_flagged?: Array<{
    row_index: number;
    channel: string | null;
    risk_level: string;
    score: number;
    categories: string[];
    text_preview: string;
  }>;
  note?: string;
}

const SAMPLE_CSV = `text,channel,date,sender,message_id,image_path
"Selling verified SBI & HDFC current mule accounts @25000 each DM @acc_broker UPI pay@oksbi +919876543210",mule_hub_test,2026-11-28T14:20:00Z,acc_broker,1001,
"Fresh stock hydro weed & MDMA available pan India safe drop delivery contact @kush_express",green_vault_test,2026-11-28T16:45:00Z,kush_express,1002,
`;

const SAMPLE_JSON = JSON.stringify(
  [
    {
      text: "Urgent loan clearance and KYC Aadhaar PAN duplicate kit ready within 2 hours WA +919811112233",
      channel: "doc_forge_demo",
      date: "2026-11-28T18:10:00Z",
      sender: "doc_agent",
      message_id: 2001,
    },
  ],
  null,
  2
);

function downloadTemplate(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ImportPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ValidationPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const selectFile = async (file: File) => {
    setSelectedFile(file);
    setResult(null);
    setPreview(null);
    setError(null);
    setValidating(true);
    try {
      const val = await validateImportFile(file);
      setPreview(val);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(
        e?.response?.data?.detail ??
          e?.message ??
          "Validation failed. Ensure the file is valid .csv or .json."
      );
    } finally {
      setValidating(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!selectedFile) return;
    setImporting(true);
    setError(null);
    try {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase();
      const res =
        ext === "csv" ? await importCSV(selectedFile) : await importJSON(selectedFile);
      setResult(res);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(e?.response?.data?.detail ?? e?.message ?? "Dataset import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void selectFile(file);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <PageHeader
        section="Collection Operations"
        title="Offline Dataset Import"
        description="Run a write-free schema dry-run and ingest exported Telegram JSON or CSV datasets into the classification pipeline."
        icon={Upload}
      />

      {/* Expected Schema Cards + Sample Downloads */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="tm-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <FileSpreadsheet size={16} className="text-emerald-700" />
              CSV Format Specification
            </div>
            <button
              type="button"
              onClick={() => downloadTemplate("telemonitor_sample.csv", SAMPLE_CSV, "text/csv")}
              className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
            >
              <Download size={12} /> Sample CSV
            </button>
          </div>
          <pre className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto font-mono leading-relaxed">
{`text,channel,date,sender,message_id,image_path
"[message text]",source_channel,2026-11-28T14:20:00Z,sender_id,1001,sample.png`}
          </pre>
        </div>

        <div className="tm-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <FileCode2 size={16} className="text-navy-700" />
              JSON / Telegram Export Format
            </div>
            <button
              type="button"
              onClick={() =>
                downloadTemplate(
                  "telemonitor_sample.json",
                  SAMPLE_JSON,
                  "application/json"
                )
              }
              className="tm-btn-sm bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
            >
              <Download size={12} /> Sample JSON
            </button>
          </div>
          <pre className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto font-mono leading-relaxed">
{`[
  {
    "text": "[message text]",
    "channel": "source_channel",
    "date": "2026-11-28T14:20:00Z",
    "sender": "sender_id"
  }
]`}
          </pre>
        </div>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`tm-card border-2 border-dashed p-10 text-center transition-colors ${
          dragOver ? "border-navy-600 bg-navy-50/40" : "border-slate-300 bg-white"
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-navy-50 border border-navy-200 text-navy-800 flex items-center justify-center mx-auto mb-3">
          <Upload size={22} />
        </div>

        <p className="font-semibold text-slate-800 text-base">
          {selectedFile ? selectedFile.name : "Drop a .csv or .json dataset to validate & preview"}
        </p>
        <p className="text-xs text-slate-500 mt-1 mb-4">
          {selectedFile
            ? `${(selectedFile.size / 1024).toFixed(1)} KB selected`
            : "Supports standard CSV tables, JSON message arrays, and Telegram Desktop JSON exports."}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <label className="cursor-pointer tm-btn-secondary text-xs">
            <span>{selectedFile ? "Choose Another File" : "Browse Dataset File"}</span>
            <input
              type="file"
              accept=".csv,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void selectFile(file);
              }}
            />
          </label>

          {selectedFile && !result && (
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={importing || validating}
              className="tm-btn-primary text-xs"
            >
              <ShieldCheck size={14} />
              {importing ? "Importing into Pipeline..." : "Ingest Dataset"}
            </button>
          )}
        </div>
      </div>

      {validating && (
        <div className="mt-4 tm-card p-4 text-xs text-slate-600 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-navy-700 animate-ping" />
          Running dry-run schema & classifier validation preview...
        </div>
      )}

      {error && (
        <div className="mt-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {/* Dry-run Validation Preview */}
      {preview && !result && (
        <div className="mt-6 tm-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-sm text-slate-900">
                Pre-Import Validation Preview
              </h2>
              {preview.note && <p className="text-xs text-slate-500 mt-0.5">{preview.note}</p>}
            </div>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={importing}
              className="tm-btn-primary text-xs"
            >
              {importing ? "Importing..." : "Confirm & Import Rows"}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Flagged in Preview</div>
              <div className="text-2xl font-bold text-red-700 tabular-nums mt-0.5">
                {preview.classification?.flagged ?? 0}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Channels Detected</div>
              <div className="text-2xl font-bold text-navy-900 tabular-nums mt-0.5">
                {Object.keys(preview.channels ?? {}).length}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Identifiers Extracted</div>
              <div className="text-2xl font-bold text-indigo-700 tabular-nums mt-0.5">
                {preview.identifiers?.total ?? 0}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Valid Timestamps</div>
              <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {preview.timestamps?.parsed ?? 0}
              </div>
            </div>
          </div>

          {preview.sample_flagged && preview.sample_flagged.length > 0 && (
            <div className="space-y-2">
              <p className="tm-label">Sample Flagged Preview</p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {preview.sample_flagged.map((s) => (
                  <div
                    key={s.row_index}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-navy-900">
                        {s.channel ? `@${s.channel}` : `Row #${s.row_index}`}
                      </span>
                      <div className="flex items-center gap-2">
                        {s.categories.map((c) => (
                          <span
                            key={c}
                            className="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-[10px]"
                          >
                            {formatCategory(c)}
                          </span>
                        ))}
                        <span className="font-mono font-bold text-red-700">
                          {s.risk_level} ({Math.round(s.score * 100)}%)
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-600 line-clamp-2">{s.text_preview}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Completed Import Result */}
      {result && (
        <div className="mt-6 tm-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-700 font-semibold text-base">
              <CheckCircle2 size={18} />
              Import Complete
              {result.batch_id != null && (
                <span className="text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md">
                  Batch #{result.batch_id}
                </span>
              )}
            </div>

            <Link to="/alerts" className="tm-btn-primary text-xs">
              Inspect Flagged Alerts <ArrowRight size={13} />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">
                {result.imported}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">Messages Imported</p>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5">
              <p className="text-2xl font-bold text-red-700 tabular-nums">{result.flagged}</p>
              <p className="text-xs text-slate-600 mt-0.5">Alerts Flagged</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <p className="text-2xl font-bold text-slate-700 tabular-nums">
                {result.duplicates}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">Duplicates Skipped</p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5">
              <p className="text-2xl font-bold text-amber-800 tabular-nums">{result.errors}</p>
              <p className="text-xs text-slate-600 mt-0.5">Row Errors</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
