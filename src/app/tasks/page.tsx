"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Search,
  AlertCircle,
  CalendarDays,
  Phone,
  Briefcase,
  GraduationCap,
  Globe,
  Plane,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { DateTimePicker } from "@/components/DateTimePicker";
import { useToast } from "@/components/ToastProvider";
import { useLiveClock } from "@/lib/useLiveSla";
import {
  buildWhatsAppUrl,
  SERVICE_LIST,
  SERVICES,
  type ServiceKey,
} from "@/lib/domain";
import type { AdvisorDTO } from "@/types/crm";

type BucketFilter = "ALL" | "OVERDUE" | "TODAY" | "UPCOMING";

interface FollowupItem {
  id: number;
  fullName: string;
  phone: string;
  whatsapp: string;
  service: ServiceKey;
  stage: string;
  corridor: string;
  language: string;
  assignedAdvisorId: number | null;
  advisorName: string;
  advisorColor: string;
  nextFollowupAt: string;
  bucket: "OVERDUE" | "TODAY" | "UPCOMING";
  latestRemark: string;
  latestRemarkAt: string | null;
}

interface FollowupCounts {
  total: number;
  overdue: number;
  today: number;
  upcoming: number;
  dueOrOverdue: number;
}

function ServiceIcon({ service }: { service: ServiceKey }) {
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

function formatDueRelative(iso: string, nowMs: number): string {
  if (!nowMs) return "";
  const dueMs = new Date(iso).getTime();
  if (Number.isNaN(dueMs)) return "";
  const diffMins = Math.round((dueMs - nowMs) / 60_000);
  if (diffMins < 0) {
    const abs = Math.abs(diffMins);
    if (abs < 60) return `${abs}m overdue`;
    const hrs = Math.floor(abs / 60);
    if (hrs < 24) return `${hrs}h overdue`;
    const days = Math.floor(hrs / 24);
    return `${days}d overdue`;
  }
  if (diffMins < 60) return `In ${Math.max(1, diffMins)}m`;
  const hrs = Math.floor(diffMins / 60);
  if (hrs < 24) return `In ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `In ${days}d`;
}

function formatDubaiDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function addDaysDubaiMorning(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, day] = fmt.format(d).split("-").map(Number);
  // 11:00 AM Dubai time (UTC+4 = 07:00 UTC)
  return new Date(Date.UTC(y, m - 1, day, 7, 0, 0, 0)).toISOString();
}

export default function FollowupsPage() {
  const { toast } = useToast();
  const nowMs = useLiveClock(30_000);

  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const isAdmin = currentUser?.role === "admin";

  const [items, setItems] = useState<FollowupItem[]>([]);
  const [counts, setCounts] = useState<FollowupCounts>({
    total: 0,
    overdue: 0,
    today: 0,
    upcoming: 0,
    dueOrOverdue: 0,
  });
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<number | null>(null);
  const [rescheduleOpenId, setRescheduleOpenId] = useState<number | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);

  // Filters
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>("ALL");
  const [advisorFilter, setAdvisorFilter] = useState<string>("ALL");
  const [serviceFilter, setServiceFilter] = useState<ServiceKey | "ALL">("ALL");
  const [search, setSearch] = useState("");

  const loadFollowups = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (isAdmin && advisorFilter !== "ALL") params.set("advisorId", advisorFilter);
        if (serviceFilter !== "ALL") params.set("service", serviceFilter);

        const [fRes, aRes] = await Promise.all([
          fetch(`/api/followups?${params.toString()}`),
          isAdmin ? fetch("/api/advisors") : Promise.resolve(null),
        ]);
        if (fRes.ok) {
          const data = await fRes.json();
          setItems(data.items ?? []);
          if (data.counts) setCounts(data.counts);
        }
        if (aRes && aRes.ok) {
          const aJson = await aRes.json();
          setAdvisors(aJson.advisors ?? []);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isAdmin, advisorFilter, serviceFilter]
  );

  useEffect(() => {
    if (!currentUser) return;
    loadFollowups();
  }, [currentUser, loadFollowups]);

  useEffect(() => {
    const onSync = () => loadFollowups(true);
    window.addEventListener("crm:leads-changed", onSync);
    return () => window.removeEventListener("crm:leads-changed", onSync);
  }, [loadFollowups]);

  const salesAdvisors = useMemo(
    () => advisors.filter((a) => a.role !== "admin" && a.active !== false),
    [advisors]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (bucketFilter !== "ALL" && item.bucket !== bucketFilter) return false;
      if (q) {
        const hay = `${item.fullName} ${item.phone} ${item.advisorName} ${item.latestRemark} ${item.stage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, bucketFilter, search]);

  const groupedSections = useMemo(() => {
    const overdue = filteredItems.filter((i) => i.bucket === "OVERDUE");
    const today = filteredItems.filter((i) => i.bucket === "TODAY");
    const upcoming = filteredItems.filter((i) => i.bucket === "UPCOMING");
    const out: {
      key: "OVERDUE" | "TODAY" | "UPCOMING";
      title: string;
      accent: string;
      rows: FollowupItem[];
    }[] = [];
    if (overdue.length > 0) {
      out.push({
        key: "OVERDUE",
        title: "Overdue",
        accent: "text-[var(--status-danger)]",
        rows: overdue,
      });
    }
    if (today.length > 0) {
      out.push({
        key: "TODAY",
        title: "Due Today",
        accent: "text-amber-700",
        rows: today,
      });
    }
    if (upcoming.length > 0) {
      out.push({
        key: "UPCOMING",
        title: "Upcoming",
        accent: "text-[var(--brand-blue)]",
        rows: upcoming,
      });
    }
    return out;
  }, [filteredItems]);

  async function handleMarkDone(item: FollowupItem) {
    setWorkingId(item.id);
    const prevDue = item.nextFollowupAt;
    setItems((cur) => cur.filter((x) => x.id !== item.id));
    try {
      const res = await fetch(`/api/leads/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextFollowupAt: null }),
      });
      if (!res.ok) {
        toast({ message: "Could not complete follow-up", tone: "danger" });
        await loadFollowups(true);
        return;
      }
      await fetch(`/api/leads/${item.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "FOLLOWUP",
          direction: "OUTBOUND",
          body: "Follow-up completed.",
        }),
      });
      toast({
        message: `Follow-up completed for ${item.fullName}`,
        tone: "success",
        onUndo: async () => {
          await fetch(`/api/leads/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nextFollowupAt: prevDue }),
          });
          await loadFollowups(true);
        },
      });
      await loadFollowups(true);
    } finally {
      setWorkingId(null);
    }
  }

  async function handleReschedule(item: FollowupItem, nextIso: string, label: string) {
    setWorkingId(item.id);
    setRescheduleOpenId(null);
    try {
      const res = await fetch(`/api/leads/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextFollowupAt: nextIso }),
      });
      if (!res.ok) {
        toast({ message: "Could not reschedule follow-up", tone: "danger" });
        return;
      }
      toast({
        message: `Rescheduled ${item.fullName} to ${label}`,
        tone: "success",
      });
      await loadFollowups(true);
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <AppShell
      onUserLoaded={setCurrentUser}
      overdueCount={counts.dueOrOverdue}
      onSelectLead={(id) => setSelectedLeadId(id)}
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Follow-ups
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Stay on top of overdue, due today, and upcoming client callbacks in one place
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[13px] font-medium text-rose-700">
              <AlertCircle className="h-4 w-4" strokeWidth={1.7} />
              <span className="tabular-nums">{counts.overdue} Overdue</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-[13px] font-medium text-amber-800">
              <Clock className="h-4 w-4" strokeWidth={1.7} />
              <span className="tabular-nums">{counts.today} Due Today</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-secondary)]">
              <CalendarDays className="h-4 w-4" strokeWidth={1.7} />
              <span className="tabular-nums">{counts.upcoming} Upcoming</span>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filter follow-ups by due status"
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-[12px]"
            >
              {(
                [
                  { id: "ALL", label: `All (${counts.total})` },
                  { id: "OVERDUE", label: `Overdue (${counts.overdue})` },
                  { id: "TODAY", label: `Today (${counts.today})` },
                  { id: "UPCOMING", label: `Upcoming (${counts.upcoming})` },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucketFilter(b.id)}
                  className={`h-full rounded-md px-2.5 font-medium transition-colors ${
                    bucketFilter === b.id
                      ? "bg-[var(--bg-obsidian)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.6}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, phone, or remark..."
                aria-label="Search follow-ups"
                className="h-9 w-[230px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-8 pr-3 text-[13px] outline-none focus:border-[var(--brand-blue)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <SelectDropdown
                value={advisorFilter}
                onChange={setAdvisorFilter}
                ariaLabel="Filter by advisor"
                size="md"
                options={[
                  { value: "ALL", label: "All Advisors" },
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

        {/* Follow-up Buckets */}
        {loading ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-16 text-center text-[13.5px] text-[var(--text-muted)]">
            Loading follow-ups...
          </div>
        ) : groupedSections.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-6 py-16 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-band)] text-[var(--text-primary)]">
              <CalendarClock className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              No scheduled follow-ups
            </h2>
            <p className="mt-1 max-w-[360px] text-[13px] text-[var(--text-muted)]">
              Schedule a follow-up from any lead drawer while logging a remark — it will appear right here so nothing slips through.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedSections.map((section) => (
              <div key={section.key} className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`text-[12px] font-semibold uppercase tracking-wider ${section.accent}`}
                  >
                    {section.title}
                  </span>
                  <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                  <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                    {section.rows.length} lead{section.rows.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {section.rows.map((item) => {
                    const isOverdue = item.bucket === "OVERDUE";
                    const isToday = item.bucket === "TODAY";
                    const isBusy = workingId === item.id;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl border bg-[var(--bg-canvas)] px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-[var(--border-strong)] ${
                          isOverdue
                            ? "border-rose-200/90"
                            : isToday
                            ? "border-amber-200/90"
                            : "border-[var(--border-hairline)]"
                        }`}
                      >
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          {/* Left: Lead info & latest remark */}
                          <div
                            onClick={() => setSelectedLeadId(item.id)}
                            className="min-w-0 flex-1 cursor-pointer space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[14.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--brand-blue)]">
                                {item.fullName}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] font-medium text-slate-700">
                                <ServiceIcon service={item.service} />
                                {SERVICES[item.service].shortLabel}
                              </span>
                              <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
                                {item.stage}
                              </span>
                              {isAdmin && (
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
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-muted)]">
                              <span
                                className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                                  isOverdue
                                    ? "text-rose-600"
                                    : isToday
                                    ? "text-amber-700"
                                    : "text-[var(--brand-blue)]"
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
                                {formatDubaiDateTime(item.nextFollowupAt)}
                                {nowMs > 0 && (
                                  <span className="ml-1 rounded-md bg-black/[0.04] px-1.5 py-0.5 text-[11px]">
                                    {formatDueRelative(item.nextFollowupAt, nowMs)}
                                  </span>
                                )}
                              </span>
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Phone className="h-3 w-3" strokeWidth={1.6} />
                                {item.phone}
                              </span>
                            </div>

                            {item.latestRemark && (
                              <p className="line-clamp-2 whitespace-pre-wrap text-[13px] leading-snug text-[var(--text-secondary)]">
                                {item.latestRemark}
                              </p>
                            )}
                          </div>

                          {/* Right: Quick 1-click actions */}
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkDone(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2} />
                              Done
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleReschedule(item, addDaysDubaiMorning(1), "Tomorrow 11:00 AM")
                              }
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                            >
                              +1d
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleReschedule(item, addDaysDubaiMorning(2), "in 2 days")
                              }
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                            >
                              +2d
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setRescheduleOpenId(
                                  rescheduleOpenId === item.id ? null : item.id
                                )
                              }
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                            >
                              Pick date
                            </button>

                            <a
                              href={buildWhatsAppUrl(
                                item.whatsapp || item.phone,
                                `Hi ${item.fullName.split(" ")[0]}, following up from Millennium Advisory regarding your ${item.corridor} inquiry.`
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-band)]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                              WhatsApp
                            </a>
                          </div>
                        </div>

                        {rescheduleOpenId === item.id && (
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                            <span className="text-[12px] text-[var(--text-muted)]">
                              Reschedule to:
                            </span>
                            <div className="w-[230px]">
                              <DateTimePicker
                                mode="datetime"
                                value={item.nextFollowupAt}
                                ariaLabel={`Reschedule follow-up for ${item.fullName}`}
                                onChange={(val) => {
                                  if (val) {
                                    handleReschedule(
                                      item,
                                      val,
                                      formatDubaiDateTime(val)
                                    );
                                  }
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        leadIds={filteredItems.map((i) => i.id)}
        onNavigateLead={(id) => setSelectedLeadId(id)}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={() => loadFollowups(true)}
      />
    </AppShell>
  );
}
