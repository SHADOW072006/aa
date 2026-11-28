import { useState, useRef } from "react";
import { Upload, FileText, FileJson, FileSearch, Download } from "lucide-react";
import {
  importCSV,
  importJSON,
  importValidate,
  getImportBatchPdfUrl,
  downloadAuthenticatedPdf,
} from "../api/client";

interface ImportResult {
  batch_id?: number;
  imported: number;
  duplicates?: number;
  flagged: number;
  errors: number;
  timestamps_unparsed?: number;
  timestamps_missing?: number;
}

interface ImportAnalysis {
  total_rows: number;
  channels: Record<string, number>;
  timestamps: { missing: number; parsed: number; epoch: number; unparsed: number };
  classification: {
    flagged: number;
    by_risk: Record<string, number>;
    by_category: Record<string, number>;
  };
  label_agreement: {
    labelled_rows: number;
    agree: number;
    disagree: number;
    agreement_rate: number;
  } | null;
  identifiers: {
    total: number;
    distinct_contact_identifiers?: number;
    by_type: Record<string, number>;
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
  sample_flagged: Array<{
    row_index: number;
    channel: string;
    risk_level: string;
    score: number;
    categories: string[];
  }>;
}

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [loading, setLoading] = useState<"analyze" | "generate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pdfDone, setPdfDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setResult(null);
    setAnalysis(null);
    setError(null);
    setPdfDone(false);
  };

  const handleFile = (f: File) => {
    if (!f.name.endsWith(".csv") && !f.name.endsWith(".json")) {
      setError("Only .csv and .json files are supported.");
      return;
    }
    setError(null);
    reset();
    setFile(f);
  };

  const onFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setLoading("analyze");
    setError(null);
    setAnalysis(null);
    try {
      const data: ImportAnalysis = await importValidate(file);
      setAnalysis(data);
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
          "Analysis failed."
      );
    } finally {
      setLoading(null);
    }
  };

  const handleGenerate = async () => {
    if (!file) return;
    setLoading("generate");
    setError(null);
    setPdfDone(false);
    setResult(null);
    try {
      let data: ImportResult;
      if (file.name.endsWith(".csv")) {
        data = await importCSV(file);
      } else {
        data = await importJSON(file);
      }
      setResult(data);
      if (data.batch_id !== undefined) {
        await downloadAuthenticatedPdf(
          getImportBatchPdfUrl(data.batch_id),
          `telemonitor_import_${data.batch_id}_report.pdf`
        );
        setPdfDone(true);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        "Import failed.";
      setError(msg);
    } finally {
      setLoading(null);
    }
  };


  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-xl font-bold text-white mb-1">Import Data</h1>
      <p className="text-sm text-gray-500 mb-6">
        Drop a CSV / JSON dataset: first <b className="text-gray-300">analyze</b> what it
        contains, then <b className="text-gray-300">generate the forensic report</b> and
        store the data. Max 50 MB.
      </p>

      {/* Schema guide */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-gray-300">
            <FileText size={15} /> CSV schema
          </div>
          <pre className="text-xs text-gray-500 leading-relaxed overflow-x-auto">
{`text,channel,created_at,sender,source_message_id,image_attachment
"[record text]",source_channel,2025-01-15T10:00:00Z,sender_id,1001,sample.png`}
          </pre>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-gray-300">
            <FileJson size={15} /> JSON schema
          </div>
          <pre className="text-xs text-gray-500 leading-relaxed overflow-x-auto">
{`[
  {
    "text": "[record text]",
    "channel": "source_channel",
    "created_at": "2025-01-15T10:00:00Z",
    "sender": "sender_id",
    "source_message_id": 1001,
    "image_attachment": "sample.png"
  }
]`}
          </pre>
        </div>
      </div>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl py-14 text-center cursor-pointer transition-colors ${
          dragOver
            ? "border-blue-500 bg-blue-950/20"
            : "border-gray-700 hover:border-gray-600 bg-gray-900/40"
        }`}
      >
        <Upload size={28} className="mx-auto mb-3 text-gray-500" />
        {file ? (
          <p className="text-sm text-gray-200 font-medium">{file.name}</p>
        ) : (
          <>
            <p className="text-sm text-gray-400">
              Drop a <strong className="text-gray-300">.csv</strong> or{" "}
              <strong className="text-gray-300">.json</strong> file here
            </p>
            <p className="text-xs text-gray-600 mt-1">or click to browse</p>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.json"
          onChange={onFileInput}
          className="hidden"
        />
      </div>

      {/* Two actions */}
      {file && (
        <div className="grid grid-cols-2 gap-3 mt-5">
          <button
            onClick={handleAnalyze}
            disabled={loading !== null}
            className="flex items-center justify-center gap-2 text-sm bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-4 py-2.5 rounded-lg transition-colors disabled:opacity-50"
          >
            <FileSearch size={15} />
            {loading === "analyze" ? "Analyzing…" : "Analyze Data"}
          </button>
          <button
            onClick={handleGenerate}
            disabled={loading !== null}
            className="flex items-center justify-center gap-2 text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-lg transition-colors disabled:opacity-50 font-medium"
          >
            <Download size={15} />
            {loading === "generate" ? "Generating…" : "Generate Report"}
          </button>
        </div>
      )}

      {loading && (
        <div className="mt-5 text-center text-sm text-gray-400">
          {loading === "analyze" ? "Analyzing file contents…" : "Importing and building the report…"}
        </div>
      )}

      {error && (
        <div className="mt-5 bg-red-950/30 border border-red-700/30 text-red-400 text-sm rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Analysis card — what the file contains (nothing stored) */}
      {analysis && (
        <div className="mt-6 bg-gray-900 border border-blue-800/40 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-blue-300 font-semibold text-sm">
              File analysis — preview only, nothing stored
            </p>
            <span className="text-xs font-mono text-gray-500">{analysis.total_rows} rows</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center mb-4">
            <div>
              <p className="text-xl font-bold text-red-400">{analysis.classification.flagged}</p>
              <p className="text-[10px] text-gray-500 uppercase tracking-wider">Would Be Flagged</p>
            </div>
            <div>
              <p className="text-xl font-bold text-gray-200">{analysis.total_rows - analysis.classification.flagged}</p>
              <p className="text-[10px] text-gray-500 uppercase tracking-wider">Benign / Other</p>
            </div>
            <div>
              <p className="text-xl font-bold text-cyan-300">{analysis.identifiers.total}</p>
              <p className="text-[10px] text-gray-500 uppercase tracking-wider">Identifiers</p>
            </div>
          </div>

          {/* Channel scam verdicts — project's own composite scorer */}
          {analysis.channel_assessment && analysis.channel_assessment.length > 0 && (
            <div className="mb-4">
              <p className="text-[10px] text-gray-500 uppercase tracking-wider mb-1.5">
                Channel assessment — composite scam score (same engine as live scans)
              </p>
              <div className="space-y-1">
                {analysis.channel_assessment.map((c) => (
                  <div key={c.channel} className="flex items-center justify-between text-xs bg-gray-800/40 rounded-lg px-3 py-1.5 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-semibold shrink-0 ${
                          c.verdict === "scam-related"
                            ? "text-red-400"
                            : c.verdict === "suspicious"
                              ? "text-amber-400"
                              : "text-green-400"
                        }`}
                      >
                        {c.verdict === "scam-related" ? "SCAM" : c.verdict === "suspicious" ? "SUSP" : "CLEAN"}
                      </span>
                      <span className="text-gray-300 truncate">@{c.channel}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-gray-500 shrink-0">
                      <span>{c.messages} msgs</span>
                      <span className={c.flagged > 0 ? "text-red-400" : ""}>{c.flagged} flagged</span>
                      {c.top_categories.length > 0 && (
                        <span className="hidden sm:inline">{c.top_categories.slice(0, 2).join(", ").replace(/_/g, " ")}</span>
                      )}
                      <span className="font-mono text-gray-300">{(c.composite_score * 100).toFixed(0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Column mapping — which file columns the project actually uses */}
          {analysis.field_mapping && Object.keys(analysis.field_mapping.columns).length > 0 && (
            <div className="mb-4">
              <p className="text-[10px] text-gray-500 uppercase tracking-wider mb-1.5">
                Column mapping — project fields ({analysis.field_mapping.mapped} used, {analysis.field_mapping.unused} unused)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(analysis.field_mapping.columns).map(([col, role]) => (
                  <span
                    key={col}
                    className={`text-[11px] px-2 py-0.5 rounded-full border font-mono ${
                      role === "not used"
                        ? "bg-gray-900 text-gray-600 border-gray-800"
                        : "bg-gray-800/70 text-gray-300 border-gray-700/70"
                    }`}
                  >
                    {col} → {role}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 mb-3">
            {Object.entries(analysis.classification.by_risk).map(([risk, n]) => (
              <span key={risk} className={`text-xs px-2 py-0.5 rounded-full border ${risk === "HIGH" ? "bg-red-500/15 text-red-300 border-red-500/30" : "bg-amber-500/15 text-amber-300 border-amber-500/30"}`}>
                {risk}: {n}
              </span>
            ))}
            {Object.entries(analysis.classification.by_category).slice(0, 6).map(([cat, n]) => (
              <span key={cat} className="text-xs bg-gray-800/70 text-gray-400 border border-gray-700/70 px-2 py-0.5 rounded-full">
                {cat.replace(/_/g, " ")}: {n}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-gray-400 border-t border-gray-800 pt-3">
            <span>Timestamps: <b className="text-gray-200">{analysis.timestamps.parsed} parsed</b>, {analysis.timestamps.epoch} epoch, {analysis.timestamps.unparsed} bad, {analysis.timestamps.missing} missing</span>
            <span>Channels: <b className="text-gray-200">{Object.keys(analysis.channels).length}</b></span>
            <span>Media rows: <b className="text-gray-200">{analysis.media_rows ?? 0}</b></span>
            {analysis.label_agreement && (
              <span>Label agreement: <b className="text-gray-200">{(analysis.label_agreement.agreement_rate * 100).toFixed(0)}%</b> of {analysis.label_agreement.labelled_rows}</span>
            )}
          </div>
        </div>
      )}

      {result && (
        <div className="mt-6 bg-green-950/30 border border-green-700/30 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-400 font-semibold text-sm">
              Import complete — data stored and classified
            </p>
            {result.batch_id !== undefined && (
              <span className="text-xs font-mono text-gray-400">Batch #{result.batch_id}</span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-3 text-center">
            <div>
              <p className="text-2xl font-bold text-white">{result.imported}</p>
              <p className="text-xs text-gray-500">Imported</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-blue-400">{result.duplicates ?? 0}</p>
              <p className="text-xs text-gray-500">Duplicates</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-red-400">{result.flagged}</p>
              <p className="text-xs text-gray-500">Flagged</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-yellow-400">{result.errors}</p>
              <p className="text-xs text-gray-500">Errors</p>
            </div>
          </div>
          {(result.timestamps_unparsed ?? 0) > 0 && (
            <p className="text-xs text-amber-300 mt-3">
              {result.timestamps_unparsed} row(s) had unparseable timestamps (stored with import time and reported in the batch summary).
            </p>
          )}
          {pdfDone && (
            <p className="mt-3 text-xs text-green-300 flex items-center gap-1.5">
              <Download size={13} /> Forensic report for this batch downloaded (check your downloads folder).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
