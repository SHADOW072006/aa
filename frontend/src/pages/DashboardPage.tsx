import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format, isSameDay, startOfDay, subDays } from "date-fns";
import {
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  FileDown,
  Flag,
  History,
  Info,
  ListChecks,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import BrandEmblem from "../components/BrandEmblem";
import ChannelDetailModal from "../components/ChannelDetailModal";
import ThreatAnalyticsChart from "../components/ThreatAnalyticsChart";
import ThreatSurfaceCard from "../components/ThreatSurfaceCard";
import {
  clearAllData,
  downloadAuthenticatedPdf,
  fetchAlertStats,
  fetchAlerts,
  fetchChannels,
  fetchScanHits,
  fetchScanJobs,
  getChannelPdfUrl,
  reviewAlert,
} from "../api/client";
import type { Alert, AlertStats, Channel, ScanJob } from "../api/client";
import { groupAlerts } from "../utils/alertGrouping";
import { formatCategory, formatDateTime, formatRelativeTime } from "../utils/formatters";

type RangeDays = 7 | 14 | 30 | 0;
type QueueTab = "all" | "high" | "pending" | "reviewed";

const CONTACT_TYPES = new Set([
  "phone",
  "upi",
  "handle",
  "wallet_usdt",
  "wallet_btc",
  "wallet_eth",
  "bank_account",
  "site",
  "email",
  "bank_card",
  "ifsc",
]);

const DRUG_CATEGORY_MARKERS = [
  "drug",
  "narcotic",
  "narcotics",
  "cartel",
  "heroin",
  "cocaine",
  "methamphetamine",
  "meth",
  "mdma",
  "cannabis",
  "psilocybin",
  "opioid",
  "fentanyl",
  "injection_drug",
];

const CYBER_FRAUD_CATEGORY_MARKERS = [
  "cyber",
  "fraud",
  "scam",
  "phishing",
  "stealer",
  "carding",
  "mule",
  "account_sale",
  "card_sale",
  "sim_sale",
  "ransomware",
  "otp",
  "sextortion",
  "blackmail",
  "extortion",
  "hawala",
  "digital_arrest",
  "pig_butchering",
];

function isCategoryInFamily(categories: string[], markers: string[]): boolean {
  return categories.some((category) =>
    markers.some((marker) => category.toLowerCase().includes(marker))
  );
}

function riskLabelForAverage(score: number): "LOW" | "GUARDED" | "ELEVATED" | "SEVERE" {
  if (score >= 0.75) return "SEVERE";
  if (score >= 0.55) return "ELEVATED";
  if (score >= 0.35) return "GUARDED";
  return "LOW";
}

function postDate(a: Alert): Date {
  return new Date(a.message?.created_at ?? a.created_at);
}

function MiniWave({ values, stroke }: { values: number[]; stroke: string }) {
  const max = Math.max(1, ...values);
  const step = 100 / Math.max(1, values.length - 1);
  const line = values
    .map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(2)},${(20 - (v / max) * 16).toFixed(2)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 22" preserveAspectRatio="none" className="w-full h-5" aria-hidden="true">
      <path d={`${line} L100,22 L0,22 Z`} fill={stroke} fillOpacity={0.12} />
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<AlertStats | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [scanJobs, setScanJobs] = useState<ScanJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [queueTab, setQueueTab] = useState<QueueTab>("all");
  const [inspectUsername, setInspectUsername] = useState<string | null>(null);

  const [showClearModal, setShowClearModal] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearMsg, setClearMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [s, a, hits, chList, jobs] = await Promise.all([
        fetchAlertStats({ include_scan: true }),
        fetchAlerts({ limit: 200 }),
        // Channel-scan findings live outside the alerts table; merge them in.
        fetchScanHits({ limit: 200 }).catch(() => [] as Alert[]),
        fetchChannels().catch(() => [] as Channel[]),
        fetchScanJobs(0, 5).catch(() => [] as ScanJob[]),
      ]);
      setStats(s);
      setAlerts(
        [...a, ...hits].sort((x, y) => postDate(y).getTime() - postDate(x).getTime())
      );
      setChannels(chList);
      setScanJobs(jobs);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Could not reach the TeleMonitor backend. Check that it is running on port 8000.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  const handleReview = async (id: number) => {
    await reviewAlert(id);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_reviewed: true } : a)));
    setStats((prev) =>
      prev && prev.unreviewed ? { ...prev, unreviewed: prev.unreviewed - 1 } : prev
    );
  };

  const handleClear = async () => {
    setClearing(true);
    setClearMsg(null);
    try {
      const res = await clearAllData();
      setClearMsg(res.message);
      await load();
      setTimeout(() => setShowClearModal(false), 1400);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } }; message?: string })?.response?.data
          ?.detail ??
        (err as { message?: string })?.message ??
        "Unknown error";
      setClearMsg("Error: " + msg);
    } finally {
      setClearing(false);
    }
  };

  const rangeAlerts = useMemo(() => {
    if (rangeDays === 0) return alerts;
    const cutoff = subDays(startOfDay(new Date()), rangeDays - 1);
    const inRange = alerts.filter((a) => postDate(a) >= cutoff);
    return inRange.length > 0 ? inRange : alerts;
  }, [alerts, rangeDays]);

  const trendCount = rangeDays === 0 ? 14 : rangeDays;

  const days = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: trendCount }, (_, i) => {
      const day = subDays(today, trendCount - 1 - i);
      const list = alerts.filter((a) => isSameDay(postDate(a), day));
      const avgScorePct = list.length
        ? (list.reduce((s, a) => s + a.score, 0) / list.length) * 100
        : 0;
      return {
        day,
        total: list.length,
        high: list.filter((a) => a.risk_level === "HIGH").length,
        medium: list.filter((a) => a.risk_level === "MEDIUM").length,
        avgScorePct,
      };
    });
  }, [alerts, trendCount]);

  const contacts = useMemo(() => {
    const map = new Map<
      string,
      { type: string; value: string; key: string; channels: Set<string>; count: number; high: number }
    >();
    for (const a of rangeAlerts) {
      for (const id of a.message.identifiers) {
        if (!CONTACT_TYPES.has(id.type)) continue;
        const norm = id.normalised || id.value;
        const k = `${id.type}:${norm}`;
        const row = map.get(k) ?? {
          type: id.type,
          value: id.value,
          key: norm,
          channels: new Set<string>(),
          count: 0,
          high: 0,
        };
        row.channels.add(a.message.channel_username);
        row.count += 1;
        if (a.risk_level === "HIGH") row.high += 1;
        map.set(k, row);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.channels.size - a.channels.size || b.count - a.count
    );
  }, [rangeAlerts]);

  const sharedContacts = useMemo(
    () => contacts.filter((c) => c.channels.size > 1),
    [contacts]
  );

  const highCount = stats?.HIGH ?? rangeAlerts.filter((a) => a.risk_level === "HIGH").length;
  const medCount = stats?.MEDIUM ?? rangeAlerts.filter((a) => a.risk_level === "MEDIUM").length;
  const totalCount = stats?.total ?? rangeAlerts.length;
  const pendingCount = stats?.unreviewed ?? rangeAlerts.filter((a) => !a.is_reviewed).length;
  const highUnreviewed = rangeAlerts.filter(
    (a) => a.risk_level === "HIGH" && !a.is_reviewed
  ).length;
  const channelsInvolved = new Set(rangeAlerts.map((a) => a.message.channel_username)).size;

  const threatBadge =
    highUnreviewed === 0
      ? { label: "LOW", text: "text-emerald-600", bg: "bg-emerald-50", stroke: "#059669" }
      : highUnreviewed <= 3
      ? { label: "GUARDED", text: "text-sky-600", bg: "bg-sky-50", stroke: "#0284c7" }
      : highUnreviewed <= 9
      ? { label: "ELEVATED", text: "text-amber-600", bg: "bg-amber-50", stroke: "#d97706" }
      : { label: "SEVERE", text: "text-red-600", bg: "bg-red-50", stroke: "#dc2626" };

  const groupedAll = useMemo(() => groupAlerts(rangeAlerts), [rangeAlerts]);
  const queueItems = useMemo(() => {
    return groupedAll.filter(({ representative: a }) => {
      if (queueTab === "high") return a.risk_level === "HIGH";
      if (queueTab === "pending") return !a.is_reviewed;
      if (queueTab === "reviewed") return a.is_reviewed;
      return true;
    });
  }, [groupedAll, queueTab]);

  const domainRisk = useMemo(() => {
    const summarize = (markers: string[]) => {
      const matches = rangeAlerts.filter((a) =>
        isCategoryInFamily(a.categories ?? [], markers)
      );
      const high = matches.filter((a) => a.risk_level === "HIGH").length;
      const avgScore = matches.length
        ? matches.reduce((sum, a) => sum + (Number(a.score) || 0), 0) / matches.length
        : 0;
      return {
        count: matches.length,
        high,
        highShare: matches.length ? Math.round((high / matches.length) * 100) : 0,
        avgScore,
        label: riskLabelForAverage(avgScore),
      };
    };

    return {
      drugs: summarize(DRUG_CATEGORY_MARKERS),
      cyber: summarize(CYBER_FRAUD_CATEGORY_MARKERS),
    };
  }, [rangeAlerts]);

  const topChannelForExport = queueItems[0]?.representative.message.channel_username ?? null;

  const handleExportReport = () => {
    if (topChannelForExport) {
      void downloadAuthenticatedPdf(
        getChannelPdfUrl(topChannelForExport),
        `telemonitor_${topChannelForExport}_dossier.pdf`
      );
      return;
    }
    const payload = JSON.stringify(
      { generated_at: new Date().toISOString(), stats, alerts: rangeAlerts.slice(0, 50) },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `telemonitor_overview_${format(new Date(), "yyyyMMdd_HHmm")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      time: string;
      title: string;
      badge: string;
      badgeCls: string;
      dotCls: string;
      onClick?: () => void;
    }> = [];

    for (const job of scanJobs.slice(0, 2)) {
      items.push({
        id: `scan-${job.id}`,
        time: formatDateTime(job.created_at),
        title: `Scanner Job #${job.id}: ${job.total_channels_scanned} channels, ${job.total_flagged} flagged`,
        badge: job.status === "done" ? "Completed" : "Info",
        badgeCls:
          job.status === "done"
            ? "bg-sky-50 text-sky-700 border-sky-200"
            : "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotCls: job.status === "done" ? "border-sky-600" : "border-emerald-600",
        onClick: () => navigate("/scan"),
      });
    }

    for (const a of rangeAlerts.slice(0, 4)) {
      items.push({
        id: `alert-${a.id}`,
        time: formatDateTime(postDate(a)),
        title: `${a.risk_level} signal in @${a.message.channel_username} (${formatCategory(
          a.categories[0] ?? "illicit_trade"
        )})`,
        badge: a.is_reviewed ? "Reviewed" : "Alert",
        badgeCls: a.is_reviewed
          ? "bg-purple-50 text-purple-700 border-purple-200"
          : a.risk_level === "HIGH"
          ? "bg-red-50 text-red-700 border-red-200"
          : "bg-amber-50 text-amber-800 border-amber-200",
        dotCls: a.is_reviewed
          ? "border-purple-600"
          : a.risk_level === "HIGH"
          ? "border-red-600"
          : "border-amber-500",
        onClick: () => setInspectUsername(a.message.channel_username),
      });
    }

    return items.slice(0, 5);
  }, [scanJobs, rangeAlerts, navigate]);

  const notifications = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      detail: string;
      level: "High" | "Medium" | "Info";
      time: string;
      onClick: () => void;
    }> = [];

    for (const c of sharedContacts.slice(0, 2)) {
      list.push({
        id: `sc-${c.type}-${c.key}`,
        title: "Cross-Channel Contact Correlation",
        detail: `${c.value} active across ${c.channels.size} channels (${c.count} posts)`,
        level: "High",
        time: "Active",
        onClick: () => navigate(`/search?q=${encodeURIComponent(c.key)}`),
      });
    }

    const topCat = stats?.top_categories?.[0];
    if (topCat) {
      list.push({
        id: `cat-${topCat.category}`,
        title: `${formatCategory(topCat.category)} Activity Detected`,
        detail: `${topCat.count} flagged posts across ${channelsInvolved} monitored channels`,
        level: "Medium",
        time: `${rangeDays === 0 ? "All time" : `${rangeDays}d`}`,
        onClick: () => navigate(`/alerts?category=${encodeURIComponent(topCat.category)}`),
      });
    }

    list.push({
      id: "engine-status",
      title: "Classifier & Extraction Engine",
      detail: "Rules engine intent_v3 active · SHA-256 chain of custody enabled",
      level: "Info",
      time: "Live",
      onClick: () => navigate("/seeds"),
    });

    return list.slice(0, 4);
  }, [sharedContacts, stats?.top_categories, channelsInvolved, rangeDays, navigate]);

  const rangeLabel =
    rangeDays === 7
      ? "Last 7 Days"
      : rangeDays === 14
      ? "Last 14 Days"
      : rangeDays === 30
      ? "Last 30 Days"
      : "All Time";

  return (
    <div className="px-6 lg:px-8 py-6 max-w-[1600px] mx-auto space-y-5">
      {/* ═════════ Page Header ═════════ */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <BrandEmblem className="w-12 h-14 shrink-0" variant="dark" />
          <div className="min-w-0">
            <h1 className="font-serif text-[26px] font-bold text-slate-900 tracking-tight leading-tight">
              Case Overview
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Real-time monitoring and analysis across all monitored channels
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button onClick={load} disabled={loading} className="tm-btn-secondary">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>

          <button
            onClick={handleExportReport}
            className="tm-btn-primary"
            title={
              topChannelForExport
                ? `Export top threat dossier PDF (@${topChannelForExport})`
                : "Export case overview JSON"
            }
          >
            <FileDown size={15} />
            Export Report
          </button>

          <div className="relative inline-flex items-center">
            <Calendar
              size={14}
              className="absolute left-3 text-slate-500 pointer-events-none"
            />
            <label htmlFor="dashboard-range-select" className="sr-only">
              Time window
            </label>
            <select
              id="dashboard-range-select"
              value={rangeDays}
              onChange={(e) => setRangeDays(Number(e.target.value) as RangeDays)}
              className="tm-select pl-8 pr-7 py-2 text-sm font-medium bg-white"
            >
              <option value={7}>Last 7 Days</option>
              <option value={14}>Last 14 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={0}>All Time</option>
            </select>
          </div>

          <button
            onClick={() => {
              setClearMsg(null);
              setShowClearModal(true);
            }}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700 hover:border-red-300 hover:bg-red-50 transition-colors"
            title="Reset workspace data"
            aria-label="Reset workspace data"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertTriangle size={16} className="shrink-0" />
          {error}
        </div>
      )}

      {/* ═════════ 6 KPI Cards Row ═════════ */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Threat Level Card */}
        <div className="tm-card p-4 pb-2 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full ${threatBadge.bg} flex items-center justify-center shrink-0`}>
              <Shield size={19} className={threatBadge.text} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Threat Level</p>
              <p className={`text-xl font-bold tracking-wide ${threatBadge.text}`}>
                {threatBadge.label}
              </p>
            </div>
          </div>
          <div className="mt-2 -mx-4">
            <MiniWave values={days.map((d) => d.high + 1)} stroke={threatBadge.stroke} />
          </div>
        </div>

        {[
          {
            label: "Flagged Posts",
            value: totalCount,
            sub: `${channelsInvolved} channels`,
            icon: Flag,
            iconCls: "bg-navy-50 text-navy-800",
            stroke: "#244f9e",
            series: days.map((d) => d.total),
          },
          {
            label: "High Risk",
            value: highCount,
            sub: totalCount ? `${Math.round((highCount / totalCount) * 100)}% of total` : "0% of total",
            icon: AlertTriangle,
            iconCls: "bg-red-50 text-red-600",
            stroke: "#dc2626",
            series: days.map((d) => d.high),
          },
          {
            label: "Medium Risk",
            value: medCount,
            sub: totalCount ? `${Math.round((medCount / totalCount) * 100)}% of total` : "0% of total",
            icon: AlertCircle,
            iconCls: "bg-amber-50 text-amber-600",
            stroke: "#d97706",
            series: days.map((d) => d.medium),
          },
          {
            label: "Shared Contacts",
            value: sharedContacts.length,
            sub: `${contacts.length} total extracted`,
            icon: Users,
            iconCls: "bg-purple-50 text-purple-700",
            stroke: "#7c3aed",
            series: days.map((d) => (d.total ? sharedContacts.length : 0)),
          },
          {
            label: "Pending Review",
            value: pendingCount,
            sub: totalCount
              ? `${totalCount - pendingCount} of ${totalCount} reviewed`
              : "0 reviewed",
            icon: Eye,
            iconCls: "bg-emerald-50 text-emerald-700",
            stroke: "#059669",
            series: days.map((d) => d.total),
          },
        ].map(({ label, value, sub, icon: Icon, iconCls, stroke, series }) => (
          <div key={label} className="tm-card p-4 pb-2 flex flex-col justify-between overflow-hidden">
            <div className="flex items-start gap-2.5">
              <div className={`w-8 h-8 rounded-lg ${iconCls} flex items-center justify-center shrink-0 mt-0.5`}>
                <Icon size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
                  {value}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>
              </div>
            </div>
            <div className="mt-1.5 -mx-4">
              <MiniWave values={series} stroke={stroke} />
            </div>
          </div>
        ))}
      </div>

      {/* ═════════ Domain Risk Row ═════════ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          {
            title: "Drug Trafficking Risk",
            data: domainRisk.drugs,
            icon: AlertTriangle,
            iconCls: "bg-red-50 text-red-700",
            barCls: "bg-red-600",
          },
          {
            title: "Cyber & Fraud Risk",
            data: domainRisk.cyber,
            icon: Shield,
            iconCls: "bg-sky-50 text-sky-700",
            barCls: "bg-sky-600",
          },
        ].map(({ title, data, icon: Icon, iconCls, barCls }) => {
          const labelCls =
            data.label === "SEVERE"
              ? "text-red-700 bg-red-50 border-red-200"
              : data.label === "ELEVATED"
              ? "text-amber-800 bg-amber-50 border-amber-200"
              : data.label === "GUARDED"
              ? "text-sky-700 bg-sky-50 border-sky-200"
              : "text-emerald-700 bg-emerald-50 border-emerald-200";
          return (
            <div key={title} className="tm-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${iconCls}`}>
                    <Icon size={17} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">{title}</p>
                    <p className="text-2xl font-bold text-slate-900 tabular-nums leading-tight">
                      {data.count}
                      <span className="text-xs font-medium text-slate-500 ml-1.5">alerts</span>
                    </p>
                  </div>
                </div>
                <span className={`text-[11px] font-bold px-2 py-1 rounded-full border ${labelCls}`}>
                  {data.label}
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                  <span>Average risk score</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {(data.avgScore * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barCls}`}
                    style={{ width: `${Math.max(0, Math.min(100, data.avgScore * 100))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                  <span>{data.high} high-risk alerts</span>
                  <span>{data.highShare}% of domain alerts</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ═════════ Middle Analytics Row ═════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5">
          <ThreatAnalyticsChart days={days} rangeLabel={rangeLabel} />
        </div>

        <div className="lg:col-span-4">
          <ThreatSurfaceCard
            channels={channels}
            topCategories={stats?.top_categories ?? []}
            contacts={contacts}
            onInspectChannel={(username) => setInspectUsername(username)}
            onSelectCategory={(cat) => navigate(`/alerts?category=${encodeURIComponent(cat)}`)}
            onSelectContact={(q) => navigate(`/search?q=${encodeURIComponent(q)}`)}
          />
        </div>

        {/* Recent Activity Timeline */}
        <div className="lg:col-span-3 tm-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <History size={16} className="text-navy-800" />
              <h2 className="text-sm font-bold text-slate-900">Recent Activity</h2>
            </div>
            <Link
              to="/alerts"
              className="text-xs font-medium text-navy-700 hover:text-navy-900 inline-flex items-center gap-1"
            >
              View All <ArrowRight size={12} />
            </Link>
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 text-center py-8">
              No recent activity recorded yet.
            </div>
          ) : (
            <div className="relative pl-4 space-y-3.5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
              {recentActivity.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="relative w-full text-left flex items-start justify-between gap-2 group"
                >
                  <span
                    className={`absolute -left-4 top-1 w-2.5 h-2.5 rounded-full bg-white border-2 ${item.dotCls}`}
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">{item.time}</p>
                    <p className="text-xs font-medium text-slate-800 group-hover:text-navy-800 leading-snug line-clamp-2">
                      {item.title}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${item.badgeCls}`}
                  >
                    {item.badge}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ═════════ Bottom Workspace Row ═════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Case Queue Table */}
        <div className="lg:col-span-7 tm-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <div className="flex items-center gap-2">
              <ListChecks size={16} className="text-navy-800" />
              <h2 className="text-sm font-bold text-slate-900">Case Queue</h2>
            </div>

            <Link
              to="/alerts"
              className="text-xs font-medium text-navy-700 hover:text-navy-900 inline-flex items-center gap-1"
            >
              View All <ArrowRight size={12} />
            </Link>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-2 flex-wrap mb-3.5">
            {(
              [
                ["all", `All (${groupedAll.length})`],
                [
                  "high",
                  `High Risk (${groupedAll.filter((g) => g.representative.risk_level === "HIGH").length})`,
                ],
                [
                  "pending",
                  `Pending (${groupedAll.filter((g) => !g.representative.is_reviewed).length})`,
                ],
                [
                  "reviewed",
                  `Reviewed (${groupedAll.filter((g) => g.representative.is_reviewed).length})`,
                ],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setQueueTab(k)}
                className={`text-xs px-3 py-1 rounded-full border font-medium transition-colors ${
                  queueTab === k
                    ? "bg-navy-800 border-navy-900 text-white"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            {queueItems.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-400">
                No cases match this filter.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-left font-semibold pb-2 pr-3">Case ID</th>
                    <th className="text-left font-semibold pb-2 pr-3">Source</th>
                    <th className="text-left font-semibold pb-2 pr-3">Status</th>
                    <th className="text-left font-semibold pb-2 pr-3">Priority</th>
                    <th className="text-left font-semibold pb-2 pr-3">Posted</th>
                    <th className="text-right font-semibold pb-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {queueItems.slice(0, 7).map(({ representative: a, occurrences }) => {
                    const isHigh = a.risk_level === "HIGH";
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">
                          {a.source === "scan" ? `S-${a.evidence_message_id}` : `#${a.id}`}
                        </td>
                        <td className="py-2.5 pr-3">
                          <button
                            onClick={() => setInspectUsername(a.message.channel_username)}
                            className="inline-flex items-center gap-1.5 text-navy-800 hover:underline font-medium text-left"
                            title="Open channel dossier"
                          >
                            <span className="w-4 h-4 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                              <Send size={9} />
                            </span>
                            <span className="font-mono">@{a.message.channel_username}</span>
                          </button>
                          {occurrences.length > 1 && (
                            <span className="ml-1.5 text-[10px] text-red-700 font-semibold">
                              +{occurrences.length - 1}ch
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {a.is_reviewed ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 size={10} /> Analyzed
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Pending Review
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              isHigh
                                ? "bg-red-50 text-red-700 border border-red-200"
                                : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {isHigh ? "High" : "Medium"}
                          </span>
                        </td>
                        <td
                          className="py-2.5 pr-3 text-slate-500 whitespace-nowrap"
                          title={formatDateTime(postDate(a))}
                        >
                          {formatRelativeTime(postDate(a), true)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {/* Scan hits aren't Alert rows, so the alert review
                              endpoint can't mark them; open the dossier instead. */}
                          {a.is_reviewed || a.source === "scan" ? (
                            <button
                              onClick={() => setInspectUsername(a.message.channel_username)}
                              className="text-[11px] text-navy-700 hover:underline font-medium"
                            >
                              Inspect
                            </button>
                          ) : (
                            <button
                              onClick={() => handleReview(a.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 transition-colors"
                            >
                              <Check size={10} /> Review
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Alerts & Notifications */}
        <div className="lg:col-span-5 tm-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-navy-800" />
              <h2 className="text-sm font-bold text-slate-900">Alerts &amp; Notifications</h2>
            </div>
            <Link
              to="/alerts"
              className="text-xs font-medium text-navy-700 hover:text-navy-900 inline-flex items-center gap-1"
            >
              View All <ArrowRight size={12} />
            </Link>
          </div>

          <div className="space-y-2.5">
            {notifications.map((n) => {
              const borderCls =
                n.level === "High"
                  ? "border-l-red-600 bg-red-50/40"
                  : n.level === "Medium"
                  ? "border-l-amber-500 bg-amber-50/40"
                  : "border-l-sky-600 bg-sky-50/40";
              const pillCls =
                n.level === "High"
                  ? "bg-red-100 text-red-700"
                  : n.level === "Medium"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-sky-100 text-sky-700";

              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={n.onClick}
                  className={`w-full text-left flex items-center justify-between gap-3 rounded-lg border border-slate-200 border-l-4 ${borderCls} px-3.5 py-3 hover:border-slate-300 transition-colors`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {n.level === "High" ? (
                      <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
                    ) : n.level === "Medium" ? (
                      <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <Info size={16} className="text-sky-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{n.title}</p>
                      <p className="text-[11.5px] text-slate-600 truncate mt-0.5">{n.detail}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${pillCls}`}>
                      {n.level}
                    </span>
                    <span className="text-[11px] text-slate-400">{n.time}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Channel detail modal */}
      {inspectUsername && (
        <ChannelDetailModal usernameOrId={inspectUsername} onClose={() => setInspectUsername(null)} />
      )}

      {/* Clear data confirmation modal */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 backdrop-blur-[2px]">
          <div className="bg-white border border-slate-300 rounded-xl max-w-md w-full mx-4 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-6 py-4 bg-red-700 text-white">
              <AlertTriangle size={20} className="shrink-0" />
              <h2 className="font-semibold text-base">Clear all workspace data?</h2>
            </div>
            <div className="p-6">
              <p className="text-slate-700 text-sm mb-2">This will permanently delete:</p>
              <ul className="text-slate-700 text-sm list-disc list-inside mb-4 space-y-1">
                <li>All scan jobs and results</li>
                <li>All alerts and messages</li>
                <li>All evidence, pivot candidates, and scores</li>
                <li>All disposition history</li>
              </ul>
              <p className="text-slate-500 text-xs mb-5">
                Your <span className="font-medium text-slate-900">channel watchlist</span> and{" "}
                <span className="font-medium text-slate-900">seed profiles</span> will be kept.
              </p>
              {clearMsg && (
                <p
                  className={`text-xs mb-4 px-3 py-2 rounded border ${
                    clearMsg.startsWith("Error")
                      ? "text-red-800 bg-red-50 border-red-300"
                      : "text-emerald-800 bg-emerald-50 border-emerald-300"
                  }`}
                >
                  {clearMsg}
                </p>
              )}
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => setShowClearModal(false)}
                  disabled={clearing}
                  className="tm-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={handleClear}
                  disabled={clearing}
                  className="tm-btn bg-red-700 hover:bg-red-800 border-red-800 text-white"
                >
                  {clearing ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  {clearing ? "Clearing…" : "Yes, clear everything"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
