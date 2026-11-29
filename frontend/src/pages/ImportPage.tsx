import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  FileSearch,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  downloadAuthenticatedPdf,
  getImportBatchPdfUrl,
  importCSV,
  importJSON,
  importValidate,
} from "../api/client";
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

interface ImportAnalysis {
  total_rows: number;
  channels: Record<string, number>;
  timestamps: {
    missing: number;
    parsed: number;
    epoch: number;
    unparsed: number;
  };
  classification: {
    flagged: number;
    by_risk: Record<string, number>;
    by_category: Record<string, number>;
  };
  label_agreement?: {
    labelled_rows: number;
    agree: number;
    disagree: number;
    agreement_rate: number;
  } | null;
  identifiers?: {
    total: number;
    distinct?: number;
    distinct_contact_identifiers?: number;
    by_type?: Record<string, number>;
    shared_across_channels: number;
  };
  media_rows?: number;
  field_mapping?: {
    columns: Record<string, string>;
    mapped: number;
    unused: number;
  };
  channel_assessment?: Array<{
    channel: string;
    messages: number;
    flagged: number;
    high: number;
    identifiers: number;
    top_categories: string[];
    composite_score: number;
    verdict: string;
  }>;
  sample_flagged?: Array<{
    row_index: number;
    channel: string | null;
    risk_level: string;
    score: number;
    categories: string[];
    text_preview?: string;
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
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState<"analyze" | "generate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pdfDone, setPdfDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".json")) {
      setError("Only .csv and .json files are supported.");
      return;
    }
    setSelectedFile(file);
    setResult(null);
    setAnalysis(null);
    setError(null);
    setPdfDone(false);
    setLoading("analyze");
    try {
      const data: ImportAnalysis = await importValidate(file);
      setAnalysis(data);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(
        e?.response?.data?.detail ??
          e?.message ??
          "Validation failed. Ensure the file is valid .csv or .json."
      );
    } finally {
      setLoading(null);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;
    setLoading("analyze");
    setError(null);
    try {
      const data: ImportAnalysis = await importValidate(selectedFile);
      setAnalysis(data);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(e?.response?.data?.detail ?? e?.message ?? "Analysis failed.");
    } finally {
      setLoading(null);
    }
  };

  const handleGenerate = async () => {
    if (!selectedFile) return;
    setLoading("generate");
    setError(null);
    setPdfDone(false);
    setResult(null);
    try {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase();
      const data: ImportResult =
        ext === "csv" ? await importCSV(selectedFile) : await importJSON(selectedFile);
      setResult(data);
      if (data.batch_id != null) {
        await downloadAuthenticatedPdf(
          getImportBatchPdfUrl(data.batch_id),
          `telemonitor_import_${data.batch_id}_report.pdf`
        );
        setPdfDone(true);
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(e?.response?.data?.detail ?? e?.message ?? "Dataset import failed.");
    } finally {
      setLoading(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void selectFile(file);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <PageHeader
        section="Collection Operations"
        title="Offline Dataset Import"
        description="Analyze an exported Telegram CSV or JSON dataset first (write-free), then ingest it into the pipeline and download the batch forensic PDF report. Max 50 MB."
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
          {selectedFile ? selectedFile.name : "Drop a .csv or .json dataset to analyze & ingest"}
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
              ref={fileRef}
              type="file"
              accept=".csv,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void selectFile(file);
                e.target.value = "";
              }}
            />
          </label>

          {selectedFile && (
            <>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={loading !== null}
                className="tm-btn-secondary text-xs"
              >
                <FileSearch size={14} />
                {loading === "analyze" ? "Analyzing..." : "Analyze Data"}
              </button>

              {!result && (
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading !== null}
                  className="tm-btn-primary text-xs"
                >
                  <ShieldCheck size={14} />
                  {loading === "generate" ? "Importing & Generating PDF..." : "Ingest & Generate Report"}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {loading && (
        <div className="mt-4 tm-card p-4 text-xs text-slate-600 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-navy-700 animate-ping" />
          {loading === "analyze"
            ? "Running dry-run analysis, channel scoring, and column mapping preview..."
            : "Importing dataset, running classification, and building the forensic batch PDF..."}
        </div>
      )}

      {error && (
        <div className="mt-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {/* Analysis Preview Card */}
      {analysis && (
        <div className="mt-6 tm-card p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-sm text-slate-900">
                File Analysis — Preview Only (Nothing Stored)
              </h2>
              {analysis.note && <p className="text-xs text-slate-500 mt-0.5">{analysis.note}</p>}
            </div>
            <span className="text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-md">
              {analysis.total_rows} rows
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Would Be Flagged</div>
              <div className="text-2xl font-bold text-red-700 tabular-nums mt-0.5">
                {analysis.classification?.flagged ?? 0}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Benign / Other</div>
              <div className="text-2xl font-bold text-slate-700 tabular-nums mt-0.5">
                {Math.max(0, analysis.total_rows - (analysis.classification?.flagged ?? 0))}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Channels Detected</div>
              <div className="text-2xl font-bold text-navy-900 tabular-nums mt-0.5">
                {Object.keys(analysis.channels ?? {}).length}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="tm-label">Identifiers Extracted</div>
              <div className="text-2xl font-bold text-indigo-700 tabular-nums mt-0.5">
                {analysis.identifiers?.total ?? 0}
              </div>
            </div>
          </div>

          {/* Channel assessment — composite scam score */}
          {analysis.channel_assessment && analysis.channel_assessment.length > 0 && (
            <div className="space-y-2">
              <p className="tm-label">
                Channel Assessment — Composite Threat Verdict (Same Engine as Live Scans)
              </p>
              <div className="space-y-1.5">
                {analysis.channel_assessment.map((c) => (
                  <div
                    key={c.channel}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          c.verdict === "scam-related"
                            ? "bg-red-50 text-red-700 border-red-200"
                            : c.verdict === "suspicious"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {c.verdict === "scam-related"
                          ? "SCAM"
                          : c.verdict === "suspicious"
                            ? "SUSPICIOUS"
                            : "CLEAN"}
                      </span>
                      <span className="font-mono font-semibold text-navy-900 truncate">
                        @{c.channel}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-600 shrink-0">
                      <span>{c.messages} msgs</span>
                      <span className={c.flagged > 0 ? "text-red-700 font-semibold" : ""}>
                        {c.flagged} flagged
                      </span>
                      {c.top_categories.length > 0 && (
                        <span className="hidden sm:inline text-slate-500">
                          {c.top_categories.slice(0, 2).map(formatCategory).join(", ")}
                        </span>
                      )}
                      <span className="font-mono font-semibold text-slate-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                        Score {(c.composite_score * 100).toFixed(0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Column mapping */}
          {analysis.field_mapping && Object.keys(analysis.field_mapping.columns).length > 0 && (
            <div className="space-y-2">
              <p className="tm-label">
                Column Mapping — Project Fields ({analysis.field_mapping.mapped} used,{" "}
                {analysis.field_mapping.unused} unused)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(analysis.field_mapping.columns).map(([col, role]) => (
                  <span
                    key={col}
                    className={`text-[11px] px-2.5 py-0.5 rounded-full border font-mono ${
                      role === "not used"
                        ? "bg-slate-50 text-slate-400 border-slate-200"
                        : "bg-indigo-50 text-indigo-800 border-indigo-200"
                    }`}
                  >
                    {col} -&gt; {role}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Risk & category distribution */}
          {(Object.keys(analysis.classification?.by_risk ?? {}).length > 0 ||
            Object.keys(analysis.classification?.by_category ?? {}).length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(analysis.classification.by_risk).map(([risk, n]) => (
                <span
                  key={risk}
                  className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold ${
                    risk === "HIGH"
                      ? "bg-red-50 text-red-700 border-red-200"
                      : risk === "MEDIUM"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {risk}: {n}
                </span>
              ))}
              {Object.entries(analysis.classification.by_category)
                .slice(0, 6)
                .map(([cat, n]) => (
                  <span
                    key={cat}
                    className="text-xs bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full"
                  >
                    {formatCategory(cat)}: {n}
                  </span>
                ))}
            </div>
          )}

          {/* Sample Flagged Preview */}
          {analysis.sample_flagged && analysis.sample_flagged.length > 0 && (
            <div className="space-y-2">
              <p className="tm-label">Sample Flagged Preview</p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {analysis.sample_flagged.map((s) => (
                  <div
                    key={s.row_index}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                    {s.text_preview && (
                      <p className="text-slate-600 line-clamp-2">{s.text_preview}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Timestamps & dataset diagnostics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600 border-t border-slate-200 pt-3">
            <span>
              Timestamps: <b className="text-slate-900">{analysis.timestamps.parsed} parsed</b>,{" "}
              {analysis.timestamps.epoch} epoch, {analysis.timestamps.unparsed} bad,{" "}
              {analysis.timestamps.missing} missing
            </span>
            <span>
              Valid Channels:{" "}
              <b className="text-slate-900">{Object.keys(analysis.channels ?? {}).length}</b>
            </span>
            <span>
              Media Rows: <b className="text-slate-900">{analysis.media_rows ?? 0}</b>
            </span>
            {analysis.label_agreement && (
              <span>
                Label Agreement:{" "}
                <b className="text-slate-900">
                  {(analysis.label_agreement.agreement_rate * 100).toFixed(0)}%
                </b>{" "}
                of {analysis.label_agreement.labelled_rows}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Completed Import Result */}
      {result && (
        <div className="mt-6 tm-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-700 font-semibold text-base">
              <CheckCircle2 size={18} />
              Import Complete — Data Stored & Classified
              {result.batch_id != null && (
                <span className="text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md">
                  Batch #{result.batch_id}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.batch_id != null && (
                <button
                  type="button"
                  onClick={() =>
                    void downloadAuthenticatedPdf(
                      getImportBatchPdfUrl(result.batch_id!),
                      `telemonitor_import_${result.batch_id}_report.pdf`
                    )
                  }
                  className="tm-btn-secondary text-xs"
                >
                  <Download size={13} /> Batch Forensic PDF
                </button>
              )}
              <Link to="/alerts" className="tm-btn-primary text-xs">
                Inspect Flagged Alerts <ArrowRight size={13} />
              </Link>
            </div>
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

          {(result.timestamps_unparsed ?? 0) > 0 && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {result.timestamps_unparsed} row(s) had unparseable timestamps (stored with import time
              and reported in the batch summary).
            </p>
          )}
          {pdfDone && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
              <Download size={13} /> Forensic report for this batch downloaded (check your downloads
              folder).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
