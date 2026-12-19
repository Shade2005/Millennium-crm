"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Search,
  Phone,
  MessageCircle,
  Users,
  FileText,
  Mail,
  ArrowLeft,
  Briefcase,
  GraduationCap,
  Globe,
  Plane,
  Clock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DateRangePicker } from "@/components/DateRangePicker";
import { SelectDropdown } from "@/components/SelectDropdown";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { TableRowsSkeleton } from "@/components/Skeletons";
import {
  formatAed,
  SERVICE_LIST,
  SERVICES,
  type ServiceKey,
} from "@/lib/domain";
import type { AdvisorDTO } from "@/types/crm";

type DatePreset = "TODAY" | "YESTERDAY" | "7D" | "30D" | "ALL" | "CUSTOM";
type RemarkTypeFilter = "ALL" | "CALL" | "WHATSAPP" | "MEETING" | "NOTE";

interface ReportSummary {
  totalLeads: number;
  contactedCount: number;
  contactedPct: number;
  untouchedCount: number;
  qualifiedPlusCount: number;
  lostCount: number;
  paidCasesCount: number;
  retainerCollectedAed: number;
  pendingBalanceAed: number;
  conversionPct: number;
}

interface AdvisorRow {
  id: number;
  name: string;
  avatarColor: string;
  onDuty: boolean;
  leads: number;
  untouched: number;
  contacted: number;
  qualifiedPlus: number;
  lost: number;
  remarksLogged: number;
  retainerCollectedAed: number;
  pendingBalanceAed: number;
}

interface RemarkItem {
  id: number;
  leadId: number;
  leadName: string;
  leadPhone: string;
  leadStage: string;
  leadService: ServiceKey;
  advisorId: number | null;
  advisorName: string;
  advisorColor: string;
  type: string;
  body: string;
  createdAt: string;
}

function getDubaiDateOffset(daysAgo: number): string {
  const now = new Date();
  const target = new Date(now.getTime() - daysAgo * 86_400_000);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(target);
}

function formatDayHeading(iso: string, todayStr: string, yesterdayStr: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dubaiStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  if (dubaiStr === todayStr) return "Today";
  if (dubaiStr === yesterdayStr) return "Yesterday";
  return d.toLocaleDateString("en-GB", {
    timeZone: "Asia/Dubai",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTimeDubai(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], {
    timeZone: "Asia/Dubai",
    hour: "numeric",
    minute: "2-digit",
  });
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #FDBA8C 0%, #F07167 100%)",
  "linear-gradient(135deg, #93C5FD 0%, #3B82F6 100%)",
  "linear-gradient(135deg, #6EE7B7 0%, #10B981 100%)",
  "linear-gradient(135deg, #C4B5FD 0%, #7C3AED 100%)",
  "linear-gradient(135deg, #FCD34D 0%, #F59E0B 100%)",
  "linear-gradient(135deg, #F9A8D4 0%, #EC4899 100%)",
];

function getLeadAvatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function getStagePillStyle(stage: string): { pill: string; dot: string } {
  const s = stage.toLowerCase();
  if (s === "contacted") {
    return {
      pill: "bg-emerald-50 text-emerald-700",
      dot: "bg-emerald-500",
    };
  }
  if (s === "new lead") {
    return {
      pill: "bg-amber-50 text-amber-700",
      dot: "bg-amber-500",
    };
  }
  if (s === "lost") {
    return {
      pill: "bg-rose-50 text-rose-700",
      dot: "bg-rose-500",
    };
  }
  if (s.includes("enrolled") || s.includes("closed")) {
    return {
      pill: "bg-emerald-100/80 text-emerald-800",
      dot: "bg-emerald-600",
    };
  }
  return {
    pill: "bg-blue-50 text-blue-700",
    dot: "bg-blue-500",
  };
}

function ServicePillIcon({ service }: { service: ServiceKey }) {
  switch (service) {
    case "WORK":
      return <Briefcase className="h-3 w-3 text-slate-500" strokeWidth={1.7} />;
    case "STUDY":
      return <GraduationCap className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.7} />;
    case "IMMIGRATION":
      return <Globe className="h-3 w-3 text-slate-500" strokeWidth={1.7} />;
    case "VISIT":
      return <Plane className="h-3 w-3 text-slate-500" strokeWidth={1.7} />;
  }
}

function RemarkChannelIcon({ type, body }: { type: string; body: string }) {
  if (type === "CALL") {
    return <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />;
  }
  if (
    type === "WHATSAPP" ||
    type === "IG_DM" ||
    /\b(whatsapp|whats\s*app|wa)\b/i.test(body)
  ) {
    return <MessageCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />;
  }
  if (type === "MEETING") {
    return <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />;
  }
  if (type === "EMAIL") {
    return <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />;
  }
  return <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />;
}

function AvatarBadgeIcon({ type }: { type: string }) {
  switch (type) {
    case "CALL":
      return <Phone className="h-2.5 w-2.5 text-slate-500" strokeWidth={2} />;
    case "WHATSAPP":
    case "IG_DM":
      return <MessageCircle className="h-2.5 w-2.5 text-slate-500" strokeWidth={2} />;
    case "MEETING":
      return <Users className="h-2.5 w-2.5 text-slate-500" strokeWidth={2} />;
    case "EMAIL":
      return <Mail className="h-2.5 w-2.5 text-slate-500" strokeWidth={2} />;
    default:
      return <FileText className="h-2.5 w-2.5 text-slate-500" strokeWidth={2} />;
  }
}

export default function ReportsPage() {
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const isAdmin = currentUser?.role === "admin";
  const initializedRoleRef = React.useRef(false);

  const [preset, setPreset] = useState<DatePreset>("TODAY");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [todayStr, setTodayStr] = useState<string>("");
  const [yesterdayStr, setYesterdayStr] = useState<string>("");
  const [advisorFilter, setAdvisorFilter] = useState<string>("ALL");
  const [serviceFilter, setServiceFilter] = useState<ServiceKey | "ALL">("ALL");

  const [remarkTypeFilter, setRemarkTypeFilter] = useState<RemarkTypeFilter>("ALL");
  const [remarkSearch, setRemarkSearch] = useState("");

  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [advisorBreakdown, setAdvisorBreakdown] = useState<AdvisorRow[]>([]);
  const [remarks, setRemarks] = useState<RemarkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);

  // Initialize Dubai today/yesterday on client mount (prerender-safe)
  useEffect(() => {
    const today = getDubaiDateOffset(0);
    const yesterday = getDubaiDateOffset(1);
    setTodayStr(today);
    setYesterdayStr(yesterday);
    setFromDate(today);
    setToDate(today);
  }, []);

  const handleUserLoaded = useCallback((user: AdvisorDTO) => {
    setCurrentUser(user);
    if (!initializedRoleRef.current) {
      initializedRoleRef.current = true;
      const today = getDubaiDateOffset(0);
      if (user.role === "admin") {
        setPreset("7D");
        setFromDate(getDubaiDateOffset(6));
        setToDate(today);
      } else {
        setPreset("TODAY");
        setFromDate(today);
        setToDate(today);
      }
    }
  }, []);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    const today = getDubaiDateOffset(0);
    if (next === "TODAY") {
      setFromDate(today);
      setToDate(today);
    } else if (next === "YESTERDAY") {
      const y = getDubaiDateOffset(1);
      setFromDate(y);
      setToDate(y);
    } else if (next === "7D") {
      setFromDate(getDubaiDateOffset(6));
      setToDate(today);
    } else if (next === "30D") {
      setFromDate(getDubaiDateOffset(29));
      setToDate(today);
    } else if (next === "ALL") {
      setFromDate("");
      setToDate("");
    }
  };

  const loadReport = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (fromDate) params.set("from", fromDate);
        if (toDate) params.set("to", toDate);
        if (advisorFilter !== "ALL") params.set("advisorId", advisorFilter);
        if (serviceFilter !== "ALL") params.set("service", serviceFilter);

        const [rRes, aRes] = await Promise.all([
          fetch(`/api/reports?${params.toString()}`),
          isAdmin ? fetch("/api/advisors") : Promise.resolve(null),
        ]);
        if (rRes.ok) {
          const data = await rRes.json();
          setSummary(data.summary);
          setAdvisorBreakdown(data.advisorBreakdown ?? []);
          setRemarks(data.remarks ?? []);
        }
        if (aRes && aRes.ok) {
          const aJson = await aRes.json();
          setAdvisors(aJson.advisors ?? []);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fromDate, toDate, advisorFilter, serviceFilter, isAdmin]
  );

  useEffect(() => {
    // Wait until client mount initializes todayStr (or ALL preset) and auth resolves
    if (!currentUser) return;
    if (!todayStr && preset !== "ALL") return;
    loadReport();
  }, [loadReport, todayStr, preset, currentUser]);

  const salesAdvisors = useMemo(
    () => advisors.filter((a) => a.role !== "admin" && a.active !== false),
    [advisors]
  );

  const selectedAdvisorObj = useMemo(
    () =>
      advisorFilter === "ALL"
        ? null
        : salesAdvisors.find((a) => String(a.id) === advisorFilter) ?? null,
    [advisorFilter, salesAdvisors]
  );

  const filteredRemarks = useMemo(() => {
    const q = remarkSearch.trim().toLowerCase();
    return remarks.filter((r) => {
      if (remarkTypeFilter === "CALL" && r.type !== "CALL") return false;
      if (
        remarkTypeFilter === "WHATSAPP" &&
        r.type !== "WHATSAPP" &&
        r.type !== "IG_DM"
      ) {
        return false;
      }
      if (remarkTypeFilter === "MEETING" && r.type !== "MEETING") return false;
      if (remarkTypeFilter === "NOTE" && r.type !== "NOTE") return false;
      if (q) {
        const hay = `${r.leadName} ${r.leadPhone} ${r.advisorName} ${r.body} ${r.leadStage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [remarks, remarkTypeFilter, remarkSearch]);

  const groupedRemarks = useMemo(() => {
    const groups: { day: string; items: RemarkItem[] }[] = [];
    for (const item of filteredRemarks) {
      const day = formatDayHeading(item.createdAt, todayStr, yesterdayStr);
      const last = groups[groups.length - 1];
      if (last && last.day === day) {
        last.items.push(item);
      } else {
        groups.push({ day, items: [item] });
      }
    }
    return groups;
  }, [filteredRemarks, todayStr, yesterdayStr]);

  async function handleExportCsv() {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (isAdmin && advisorFilter !== "ALL") params.set("advisorId", advisorFilter);
      if (serviceFilter !== "ALL") params.set("service", serviceFilter);

      const res = await fetch(`/api/reports/export?${params.toString()}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const match = cd.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] || `millennium-report-${fromDate || "all"}-to-${toDate || "now"}.csv`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <AppShell
      onUserLoaded={handleUserLoaded}
      onSelectLead={(id) => setSelectedLeadId(id)}
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
                {!isAdmin
                  ? "My Reports"
                  : selectedAdvisorObj
                  ? `${selectedAdvisorObj.name} — Report`
                  : "Reports"}
              </h1>
              {isAdmin && selectedAdvisorObj && (
                <button
                  type="button"
                  onClick={() => setAdvisorFilter("ALL")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Overall team
                </button>
              )}
            </div>
            <p className="text-[13px] text-[var(--text-muted)]">
              {isAdmin
                ? "Track total leads, retainers collected, individual advisor performance, and everyday remarks in one place"
                : "Track your leads, daily remarks, and download your report as CSV / Excel"}
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || exportingCsv}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" strokeWidth={1.6} />
            <span>
              {exportingCsv
                ? "Exporting..."
                : isAdmin && advisorFilter === "ALL"
                ? "Download Excel"
                : "Download CSV"}
            </span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Quick Day Presets */}
            <div
              role="group"
              aria-label="Date range presets"
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-[12px]"
            >
              {(
                [
                  { id: "TODAY", label: "Today" },
                  { id: "YESTERDAY", label: "Yesterday" },
                  { id: "7D", label: "7D" },
                  { id: "30D", label: "30D" },
                  { id: "ALL", label: "All Time" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`h-full rounded-md px-2.5 font-medium transition-colors ${
                    preset === p.id
                      ? "bg-[var(--bg-obsidian)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Calendar Range Picker */}
            <DateRangePicker
              from={fromDate}
              to={toDate}
              todayKey={todayStr}
              onChange={(nextFrom, nextTo) => {
                setFromDate(nextFrom);
                setToDate(nextTo);
                if (!nextFrom && !nextTo) {
                  setPreset("ALL");
                } else {
                  setPreset("CUSTOM");
                }
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <SelectDropdown
                value={advisorFilter}
                onChange={setAdvisorFilter}
                ariaLabel="Filter by advisor"
                size="md"
                options={[
                  { value: "ALL", label: "Overall Team" },
                  ...salesAdvisors.map((a) => ({
                    value: String(a.id),
                    label: a.name,
                    dotColor: a.avatarColor,
                  })),
                ]}
              />
            )}
            <SelectDropdown
              value={serviceFilter}
              onChange={(val) => setServiceFilter(val as ServiceKey | "ALL")}
              ariaLabel="Filter by service"
              size="md"
              options={[
                { value: "ALL", label: "All Services" },
                ...SERVICE_LIST.map((s) => ({ value: s.key, label: s.label })),
              ]}
            />
          </div>
        </div>

        {/* 5 Breathable KPI Cards */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Total Leads
            </div>
            <div className="tabular-nums mt-2 text-[28px] font-semibold tracking-[-0.02em]">
              {loading ? "—" : summary?.totalLeads ?? 0}
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)]">
              {preset === "ALL" ? "All time" : fromDate === toDate ? fromDate : `${fromDate} – ${toDate}`}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Contacted Rate
            </div>
            <div className="tabular-nums mt-2 text-[28px] font-semibold tracking-[-0.02em]">
              {loading ? "—" : `${summary?.contactedPct ?? 0}%`}
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
              {loading
                ? "—"
                : `${summary?.contactedCount ?? 0} contacted · ${summary?.untouchedCount ?? 0} untouched`}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Qualified / Active
            </div>
            <div className="tabular-nums mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[var(--brand-blue)]">
              {loading ? "—" : summary?.qualifiedPlusCount ?? 0}
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)]">
              Assessment stage or later
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Retainer Collected
            </div>
            <div className="tabular-nums mt-2 text-[26px] font-semibold tracking-[-0.02em] text-emerald-700">
              {loading ? "—" : formatAed(summary?.retainerCollectedAed ?? 0)}
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
              {loading
                ? "—"
                : `${summary?.paidCasesCount ?? 0} paid · ${formatAed(summary?.pendingBalanceAed ?? 0)} pending`}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Lost / Conversion
            </div>
            <div className="tabular-nums mt-2 text-[28px] font-semibold tracking-[-0.02em]">
              {loading ? "—" : summary?.lostCount ?? 0}
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
              {loading ? "—" : `${summary?.conversionPct ?? 0}% paid conversion`}
            </div>
          </div>
        </div>

        {/* Individual Advisor Breakdown (8 clean columns, admin-only) */}
        {isAdmin && advisorFilter === "ALL" && (
          <section className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-4">
              <div>
                <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  Team Performance
                </h2>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Click any advisor row to open their individual report and everyday remarks
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-[12px] font-medium text-[var(--text-muted)]">
                    <th className="py-3 pl-5 pr-4">Advisor</th>
                    <th className="py-3 px-3 text-right">Leads</th>
                    <th className="py-3 px-3 text-right">New</th>
                    <th className="py-3 px-3 text-right">Contacted</th>
                    <th className="py-3 px-3 text-right">Qualified+</th>
                    <th className="py-3 px-3 text-right">Lost</th>
                    <th className="py-3 px-3 text-right">Remarks</th>
                    <th className="py-3 pl-3 pr-5 text-right">Retainer (AED)</th>
                  </tr>
                </thead>
                {loading ? (
                  <TableRowsSkeleton rows={6} cols={8} />
                ) : (
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13.5px]">
                  {advisorBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[var(--text-muted)]">
                        No advisor data for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    advisorBreakdown.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setAdvisorFilter(String(row.id))}
                        className="cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                      >
                        <td className="py-3.5 pl-5 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
                              style={{ backgroundColor: row.avatarColor }}
                            >
                              {initials(row.name)}
                            </span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {row.name}
                            </span>
                            <span
                              title={row.onDuty ? "Present" : "Away"}
                              className={`h-2 w-2 rounded-full ${
                                row.onDuty ? "bg-emerald-500" : "bg-amber-400"
                              }`}
                            />
                          </div>
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right font-semibold">
                          {row.leads}
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right">
                          {row.untouched > 0 ? (
                            <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[12px] font-medium text-amber-700">
                              {row.untouched}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">0</span>
                          )}
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right text-[var(--text-secondary)]">
                          {row.contacted}
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right font-medium text-[var(--brand-blue)]">
                          {row.qualifiedPlus}
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right text-[var(--text-muted)]">
                          {row.lost}
                        </td>
                        <td className="tabular-nums py-3 px-3 text-right font-medium text-[var(--text-primary)]">
                          {row.remarksLogged}
                        </td>
                        <td className="tabular-nums py-3.5 pl-3 pr-5 text-right">
                          <div className="font-semibold text-emerald-700">
                            {formatAed(row.retainerCollectedAed)}
                          </div>
                          {row.pendingBalanceAed > 0 && (
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {formatAed(row.pendingBalanceAed)} pending
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                )}
              </table>
            </div>
          </section>
        )}

        {/* Everyday Remarks Feed */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Everyday Remarks ({filteredRemarks.length})
              </h2>
              <p className="text-[12.5px] text-[var(--text-muted)]">
                Real calls, WhatsApps, office visits, and notes logged during the selected dates
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.6}
                />
                <input
                  type="search"
                  value={remarkSearch}
                  onChange={(e) => setRemarkSearch(e.target.value)}
                  placeholder="Search remarks or client..."
                  aria-label="Search remarks"
                  className="h-8 w-[200px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] pl-8 pr-2.5 text-[12.5px] outline-none focus:border-[var(--brand-blue)] focus:bg-[var(--bg-canvas)]"
                />
              </div>

              <div className="inline-flex h-8 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[12px]">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "CALL", label: "Calls" },
                    { id: "WHATSAPP", label: "WhatsApp" },
                    { id: "MEETING", label: "Meetings" },
                    { id: "NOTE", label: "Notes" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRemarkTypeFilter(t.id)}
                    className={`h-full rounded-md px-2 font-medium transition-colors ${
                      remarkTypeFilter === t.id
                        ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="px-5 py-4">
            {loading ? (
              <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                Loading remarks...
              </div>
            ) : groupedRemarks.length === 0 ? (
              <div className="py-12 text-center text-[14px] text-[var(--text-muted)]">
                No remarks logged in this date range.
              </div>
            ) : (
              <div className="space-y-6">
                {groupedRemarks.map((group) => (
                  <div key={group.day} className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {group.day}
                      </span>
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                      <span className="tabular-nums text-[11.5px] text-[var(--text-muted)]">
                        {group.items.length} remark{group.items.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {group.items.map((item) => {
                        const stageStyle = getStagePillStyle(item.leadStage);
                        const initial = (item.leadName.trim()[0] || "?").toUpperCase();
                        return (
                          <div
                            key={item.id}
                            onClick={() => setSelectedLeadId(item.leadId)}
                            className="flex cursor-pointer items-center gap-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-[var(--border-strong)] hover:shadow-[0_2px_8px_rgba(15,23,42,0.05)]"
                          >
                            {/* Lead Initial Avatar + Activity Corner Badge */}
                            <div className="relative shrink-0">
                              <div
                                className="flex h-10 w-10 items-center justify-center rounded-full text-[15px] font-semibold text-white shadow-2xs"
                                style={{ background: getLeadAvatarGradient(item.leadName) }}
                              >
                                {initial}
                              </div>
                              <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-slate-200/90 bg-white shadow-2xs">
                                <AvatarBadgeIcon type={item.type} />
                              </span>
                            </div>

                            {/* Center: Name + Service + Stage / Remark Body */}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-[14.5px] font-semibold text-[var(--text-primary)]">
                                  {item.leadName}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] font-medium text-slate-700">
                                  <ServicePillIcon service={item.leadService} />
                                  {SERVICES[item.leadService].shortLabel}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${stageStyle.pill}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${stageStyle.dot}`} />
                                  {item.leadStage}
                                </span>
                              </div>
                              <div className="flex items-start gap-1.5 text-[13.5px] leading-snug text-[var(--text-secondary)]">
                                <span className="mt-0.5">
                                  <RemarkChannelIcon type={item.type} body={item.body} />
                                </span>
                                <p className="min-w-0 whitespace-pre-wrap break-words">{item.body}</p>
                              </div>
                            </div>

                            {/* Right: Advisor Pill + Timestamp */}
                            <div className="flex shrink-0 flex-col items-end justify-between gap-1.5 self-stretch py-0.5">
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium"
                                style={{
                                  backgroundColor: `${item.advisorColor}1A`,
                                  color: item.advisorColor,
                                }}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: item.advisorColor }}
                                />
                                {item.advisorName}
                              </span>
                              <span className="inline-flex items-center gap-1 tabular-nums text-[12px] text-[var(--text-muted)]">
                                <Clock className="h-3.5 w-3.5 opacity-65" strokeWidth={1.6} />
                                {formatTimeDubai(item.createdAt)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={() => loadReport(true)}
      />
    </AppShell>
  );
}
