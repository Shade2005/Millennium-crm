"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Plus,
  ArrowRight,
  ArrowUpDown,
  MessageSquare,
  FileText,
  Calendar,
  Clock,
  Bookmark,
  X,
  AlertTriangle,
  Briefcase,
  GraduationCap,
  Globe2,
  Plane,
  ArrowLeftRight,
  Languages,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PipelineTelemetryCards } from "@/components/TelemetryCharts";
import { AddLeadModal } from "@/components/AddLeadModal";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import {
  KanbanBoardSkeleton,
  PipelineTelemetrySkeleton,
  TableRowsSkeleton,
} from "@/components/Skeletons";
import { useToast } from "@/components/ToastProvider";
import { SelectDropdown } from "@/components/SelectDropdown";
import { getLiveSlaState, useLiveClock } from "@/lib/useLiveSla";
import {
  formatAed,
  isClosedStage,
  isRetainerOrLater,
  mapStageToUnified,
  SERVICE_LIST,
  SERVICES,
  UNIFIED_STAGES,
  type ServiceKey,
} from "@/lib/domain";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

function leadInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

const SERVICE_ICONS: Record<ServiceKey, React.ElementType> = {
  STUDY: GraduationCap,
  WORK: Briefcase,
  IMMIGRATION: Globe2,
  VISIT: Plane,
};

type QuickFilterKey = "ALL" | "HANDOVER" | "UNTOUCHED" | "MISSING_DOCS" | "RETAINER_PAID";

function formatShortDateTime(iso: string, nowMs: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = nowMs ? new Date(nowMs) : null;
  const isToday =
    now &&
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return `Today · ${d.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatAgeShort(iso: string, nowMs: number): string {
  if (!nowMs) return "";
  const created = new Date(iso).getTime();
  if (Number.isNaN(created)) return "";
  const mins = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

interface SavedView {
  id: string;
  label: string;
  service: ServiceKey | "ALL";
  advisorId: string;
  quickFilter: QuickFilterKey;
  search: string;
  viewMode: "kanban" | "table";
  builtin?: boolean;
}

const BUILTIN_VIEWS: SavedView[] = [
  {
    id: "builtin-all",
    label: "All active",
    service: "ALL",
    advisorId: "ALL",
    quickFilter: "ALL",
    search: "",
    viewMode: "kanban",
    builtin: true,
  },
  {
    id: "builtin-handover",
    label: "Handovers",
    service: "ALL",
    advisorId: "ALL",
    quickFilter: "HANDOVER",
    search: "",
    viewMode: "kanban",
    builtin: true,
  },
  {
    id: "builtin-untouched",
    label: "Untouched SLA",
    service: "ALL",
    advisorId: "ALL",
    quickFilter: "UNTOUCHED",
    search: "",
    viewMode: "table",
    builtin: true,
  },
  {
    id: "builtin-missing-docs",
    label: "Missing docs",
    service: "ALL",
    advisorId: "ALL",
    quickFilter: "MISSING_DOCS",
    search: "",
    viewMode: "table",
    builtin: true,
  },
  {
    id: "builtin-retainer",
    label: "Retainer paid",
    service: "ALL",
    advisorId: "ALL",
    quickFilter: "RETAINER_PAID",
    search: "",
    viewMode: "kanban",
    builtin: true,
  },
];

const SAVED_VIEWS_STORAGE_KEY = "millennium_crm_saved_views_v1";

const FILING_STAGES = new Set([
  "Processing / Filed",
  "Applied",
  "Filed",
  "Submitted",
  "Offer & Visa",
  "Docs Ready",
]);

interface StageGatePrompt {
  lead: LeadSummaryDTO;
  targetStage: string;
  kind: "RETAINER" | "DOCS";
  retainerInput: string;
}

function PipelineContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  // Tick every 30s (not 1s) so large pipelines stay smooth on all devices
  const nowMs = useLiveClock(30_000);

  const initialService =
    (searchParams.get("service") as ServiceKey | "ALL" | null) || "ALL";
  const initialAdvisor = searchParams.get("advisorId") || "ALL";
  const initialLeadParam = searchParams.get("lead");

  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [totalMatching, setTotalMatching] = useState<number>(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingMoreCols, setLoadingMoreCols] = useState<Record<string, boolean>>({});
  const [pipelineSummary, setPipelineSummary] = useState<{
    totalAll: number;
    stageCounts: Record<string, number>;
    serviceCounts: Partial<Record<ServiceKey, number>>;
    untouchedCount: number;
    retainerPaidCount: number;
  } | null>(null);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [weeklyLeads, setWeeklyLeads] = useState<
    { day: string; prior: number; current: number }[]
  >([]);
  const [slaCompliancePct, setSlaCompliancePct] = useState(100);
  const [retainersCollectedAed, setRetainersCollectedAed] = useState(0);
  const [loading, setLoading] = useState(true);

  const [service, setService] = useState<ServiceKey | "ALL">(initialService);
  const [advisorId, setAdvisorId] = useState<string>(initialAdvisor);
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(
    initialLeadParam ? Number(initialLeadParam) || null : null
  );
  const [hiddenLeadIds, setHiddenLeadIds] = useState<Set<number>>(new Set());
  const [addOpen, setAddOpen] = useState(searchParams.get("add") === "1");
  const [dragLeadId, setDragLeadId] = useState<number | null>(null);
  const [columnLimits, setColumnLimits] = useState<Record<string, number>>({});
  const [tableLimit, setTableLimit] = useState<number>(50);
  const kanbanScrollRef = useRef<HTMLDivElement>(null);
  const dragPointerXRef = useRef<number | null>(null);

  // Smooth horizontal edge auto-scroll when dragging a card near left/right edge
  useEffect(() => {
    if (dragLeadId === null) {
      dragPointerXRef.current = null;
      return;
    }

    function handleDragOver(e: DragEvent) {
      dragPointerXRef.current = e.clientX;
    }

    function handleDragEnd() {
      dragPointerXRef.current = null;
    }

    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragend", handleDragEnd);
    window.addEventListener("drop", handleDragEnd);

    let rafId = 0;
    const EDGE_ZONE = 120;
    const MAX_SPEED = 22;

    const tick = () => {
      const container = kanbanScrollRef.current;
      const x = dragPointerXRef.current;
      if (container && x !== null) {
        const rect = container.getBoundingClientRect();
        if (x > rect.right - EDGE_ZONE) {
          const intensity = Math.min(1, Math.max(0, (x - (rect.right - EDGE_ZONE)) / EDGE_ZONE));
          container.scrollLeft += Math.round(4 + intensity * MAX_SPEED);
        } else if (x < rect.left + EDGE_ZONE) {
          const intensity = Math.min(1, Math.max(0, (rect.left + EDGE_ZONE - x) / EDGE_ZONE));
          container.scrollLeft -= Math.round(4 + intensity * MAX_SPEED);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragend", handleDragEnd);
      window.removeEventListener("drop", handleDragEnd);
    };
  }, [dragLeadId]);
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const [stageGate, setStageGate] = useState<StageGatePrompt | null>(null);

  // Saved Views
  const [customViews, setCustomViews] = useState<SavedView[]>([]);
  const [activeViewId, setActiveViewId] = useState<string>("builtin-all");
  const [pinningView, setPinningView] = useState(false);
  const [newViewLabel, setNewViewLabel] = useState("");

  const isAdmin = currentUser?.role === "admin";

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_VIEWS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCustomViews(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const srv = searchParams.get("service") as ServiceKey | null;
    if (srv && SERVICES[srv]) {
      setService(srv);
    } else if (!searchParams.get("service")) {
      setService("ALL");
    }
    const adv = searchParams.get("advisorId");
    setAdvisorId(adv || "ALL");
    const quick = searchParams.get("quick") as QuickFilterKey | null;
    if (quick && ["ALL", "HANDOVER", "UNTOUCHED", "MISSING_DOCS", "RETAINER_PAID"].includes(quick)) {
      setQuickFilter(quick);
      const mapView: Record<QuickFilterKey, string> = {
        ALL: "builtin-all",
        HANDOVER: "builtin-handover",
        UNTOUCHED: "builtin-untouched",
        MISSING_DOCS: "builtin-missing-docs",
        RETAINER_PAID: "builtin-retainer",
      };
      setActiveViewId(mapView[quick]);
      if (quick === "UNTOUCHED" || quick === "MISSING_DOCS") {
        setViewMode("table");
      } else {
        setViewMode("kanban");
      }
    } else {
      setQuickFilter("ALL");
      setActiveViewId("builtin-all");
      setViewMode("kanban");
    }
    const leadParam = searchParams.get("lead");
    if (leadParam) {
      const parsed = Number(leadParam);
      if (parsed) setSelectedLeadId(parsed);
    }
    if (searchParams.get("add") === "1") {
      setAddOpen(true);
    }
  }, [searchParams]);

  const selectLead = useCallback((id: number | null) => {
    setSelectedLeadId(id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (id !== null) {
        url.searchParams.set("lead", String(id));
      } else {
        url.searchParams.delete("lead");
      }
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const buildPipelineLeadsUrl = useCallback(
    (offset = 0, limit = 200, stage?: string) => {
      const p = new URLSearchParams();
      if (!stage) p.set("includePipelineSummary", "1");
      p.set("limit", String(limit));
      p.set("offset", String(offset));
      p.set("sort", "NEWEST");
      if (service !== "ALL") p.set("service", service);
      if (advisorId !== "ALL") p.set("advisorId", advisorId);
      if (quickFilter !== "ALL") p.set("quick", quickFilter);
      if (debouncedSearch) p.set("search", debouncedSearch);
      if (stage) p.set("stage", stage);
      return `/api/leads?${p.toString()}`;
    },
    [service, advisorId, quickFilter, debouncedSearch]
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [lRes, aRes, dRes] = await Promise.all([
          fetch(buildPipelineLeadsUrl(0, 200)),
          fetch("/api/advisors"),
          fetch("/api/dashboard"),
        ]);
        const [lJson, aJson, dJson] = await Promise.all([
          lRes.json(),
          aRes.json(),
          dRes.json(),
        ]);
        setLeads(lJson.leads ?? []);
        setTotalMatching(
          typeof lJson.totalMatching === "number"
            ? lJson.totalMatching
            : (lJson.leads ?? []).length
        );
        if (lJson.pipelineSummary) {
          setPipelineSummary(lJson.pipelineSummary);
        }
        setAdvisors(aJson.advisors ?? []);
        setWeeklyLeads(dJson.weeklyLeads ?? []);
        setSlaCompliancePct(dJson.kpis?.slaCompliancePct ?? 100);
        setRetainersCollectedAed(dJson.kpis?.retainersCollectedAed ?? 0);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [buildPipelineLeadsUrl]
  );

  async function handleLoadMoreStage(stage: string, loadedCount: number) {
    if (loadingMoreCols[stage]) return;
    setLoadingMoreCols((prev) => ({ ...prev, [stage]: true }));
    try {
      const res = await fetch(buildPipelineLeadsUrl(loadedCount, 40, stage));
      if (!res.ok) return;
      const json = await res.json();
      const nextRows: LeadSummaryDTO[] = json.leads ?? [];
      if (nextRows.length > 0) {
        setLeads((cur) => {
          const seen = new Set(cur.map((x) => x.id));
          const merged = [...cur];
          for (const r of nextRows) {
            if (!seen.has(r.id)) merged.push(r);
          }
          return merged;
        });
      }
      setColumnLimits((prev) => ({
        ...prev,
        [stage]: Math.max(prev[stage] ?? 40, loadedCount + Math.max(nextRows.length, 40)),
      }));
    } finally {
      setLoadingMoreCols((prev) => ({ ...prev, [stage]: false }));
    }
  }

  async function handleLoadMoreServer() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(buildPipelineLeadsUrl(leads.length, 150));
      if (!res.ok) return;
      const json = await res.json();
      const nextRows: LeadSummaryDTO[] = json.leads ?? [];
      setLeads((cur) => {
        const seen = new Set(cur.map((x) => x.id));
        const merged = [...cur];
        for (const r of nextRows) {
          if (!seen.has(r.id)) merged.push(r);
        }
        return merged;
      });
      if (typeof json.totalMatching === "number") {
        setTotalMatching(json.totalMatching);
      }
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onSync = () => loadData(true);
    window.addEventListener("crm:leads-changed", onSync);
    return () => window.removeEventListener("crm:leads-changed", onSync);
  }, [loadData]);

  const visibleLeads = useMemo(
    () => leads.filter((l) => !hiddenLeadIds.has(l.id)),
    [leads, hiddenLeadIds]
  );

  const serviceCounts = useMemo(() => {
    if (pipelineSummary?.serviceCounts) return pipelineSummary.serviceCounts;
    return visibleLeads.reduce<Partial<Record<ServiceKey, number>>>((acc, l) => {
      acc[l.service] = (acc[l.service] || 0) + 1;
      return acc;
    }, {});
  }, [pipelineSummary, visibleLeads]);

  const filteredLeads = useMemo(() => {
    const list = visibleLeads.filter((l) => {
      if (service !== "ALL" && l.service !== service) return false;
      if (advisorId !== "ALL" && String(l.assignedAdvisorId) !== advisorId) {
        return false;
      }
      if (quickFilter === "HANDOVER" && !l.handoverPending) {
        return false;
      }
      if (quickFilter === "UNTOUCHED" && (l.firstContactedAt || isClosedStage(l.stage))) {
        return false;
      }
      if (quickFilter === "MISSING_DOCS" && l.docSummary.missing === 0) {
        return false;
      }
      if (quickFilter === "RETAINER_PAID" && !isRetainerOrLater(l.service, l.stage)) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay =
          `${l.fullName} ${l.phone} ${l.corridor} ${l.campaignName} ${l.language}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Float handover-pending leads to the top, then sort newest first
    return [...list].sort((a, b) => {
      const aHo = a.handoverPending ? 1 : 0;
      const bHo = b.handoverPending ? 1 : 0;
      if (aHo !== bHo) return bHo - aHo;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [visibleLeads, service, advisorId, quickFilter, search]);

  const filteredLeadIds = useMemo(() => filteredLeads.map((l) => l.id), [filteredLeads]);

  const columns: string[] =
    service === "ALL" ? [...UNIFIED_STAGES] : SERVICES[service].stages;

  function applySavedView(v: SavedView) {
    setActiveViewId(v.id);
    setService(v.service);
    setAdvisorId(v.advisorId);
    setQuickFilter(v.quickFilter);
    setSearch(v.search);
    setViewMode(v.viewMode);
  }

  function handleSaveCurrentView(e: React.FormEvent) {
    e.preventDefault();
    const label = newViewLabel.trim();
    if (!label) return;
    const view: SavedView = {
      id: `custom-${Date.now()}`,
      label,
      service,
      advisorId,
      quickFilter,
      search,
      viewMode,
    };
    const next = [...customViews, view];
    setCustomViews(next);
    setActiveViewId(view.id);
    setNewViewLabel("");
    setPinningView(false);
    try {
      localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    toast({ message: `Pinned view "${label}"`, tone: "success" });
  }

  function handleDeleteSavedView(id: string) {
    const next = customViews.filter((v) => v.id !== id);
    setCustomViews(next);
    if (activeViewId === id) setActiveViewId("builtin-all");
    try {
      localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  async function commitLeadPatch(
    lead: LeadSummaryDTO,
    payload: Record<string, unknown>,
    toastMessage: string,
    undoPayload?: Record<string, unknown>
  ) {
    const prevLeads = leads;

    // Optimistic state update
    setLeads((cur) =>
      cur.map((item) => {
        if (item.id !== lead.id) return item;
        const next = { ...item };
        if (typeof payload.stage === "string") {
          next.stage = payload.stage;
          if (payload.stage !== "New Lead" && !next.firstContactedAt) {
            next.firstContactedAt = new Date().toISOString();
          }
        }
        if (typeof payload.retainerPaidAed === "number") {
          next.retainerPaidAed = payload.retainerPaidAed;
        }
        if (payload.assignedAdvisorId !== undefined) {
          const advId = payload.assignedAdvisorId as number | null;
          next.assignedAdvisorId = advId;
          const adv = advisors.find((a) => a.id === advId) ?? null;
          next.advisor = adv
            ? {
                id: adv.id,
                name: adv.name,
                title: adv.title,
                avatarColor: adv.avatarColor,
              }
            : null;
        }
        return next;
      })
    );

    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setLeads(prevLeads);
        toast({ message: "Update failed — reverted", tone: "danger" });
        return;
      }

      toast({
        message: toastMessage,
        tone: "success",
        onUndo: undoPayload
          ? async () => {
              setLeads(prevLeads);
              await fetch(`/api/leads/${lead.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(undoPayload),
              });
              loadData(true);
            }
          : undefined,
      });

      loadData(true);
    } catch {
      setLeads(prevLeads);
      toast({ message: "Network error — reverted", tone: "danger" });
    }
  }

  async function moveLeadToStage(
    lead: LeadSummaryDTO,
    targetColumn: string,
    skipGate = false
  ) {
    const concreteStage = targetColumn;

    if (concreteStage === lead.stage) return;

    // Stage-gate checks
    if (!skipGate) {
      if (isRetainerOrLater(lead.service, concreteStage) && lead.retainerPaidAed <= 0) {
        setStageGate({
          lead,
          targetStage: concreteStage,
          kind: "RETAINER",
          retainerInput: "",
        });
        return;
      }
      if (FILING_STAGES.has(concreteStage) && lead.docSummary.missing > 0) {
        setStageGate({
          lead,
          targetStage: concreteStage,
          kind: "DOCS",
          retainerInput: String(lead.retainerPaidAed),
        });
        return;
      }
    }

    await commitLeadPatch(
      lead,
      { stage: concreteStage },
      `${lead.fullName} moved to ${concreteStage}`,
      { stage: lead.stage, firstContactedAt: lead.firstContactedAt }
    );
  }

  const untouchedCount = visibleLeads.filter(
    (l) => !l.firstContactedAt && !isClosedStage(l.stage)
  ).length;
  const overdueCount = visibleLeads.filter(
    (l) =>
      nowMs > 0 &&
      l.firstContactedAt &&
      !isClosedStage(l.stage) &&
      l.nextFollowupAt &&
      new Date(l.nextFollowupAt).getTime() < nowMs
  ).length;
  const missingDocsCount = visibleLeads.filter(
    (l) => l.docSummary.missing > 0
  ).length;
  const handoverCount = visibleLeads.filter((l) => l.handoverPending).length;
  const retainerPaidCount = visibleLeads.filter((l) =>
    isRetainerOrLater(l.service, l.stage)
  ).length;

  const builtinCounts: Record<string, number> = {
    "builtin-all": pipelineSummary?.totalAll ?? visibleLeads.length,
    "builtin-handover": handoverCount,
    "builtin-untouched": pipelineSummary?.untouchedCount ?? untouchedCount,
    "builtin-missing-docs": missingDocsCount,
    "builtin-retainer": pipelineSummary?.retainerPaidCount ?? retainerPaidCount,
  };

  const allViews = [...BUILTIN_VIEWS, ...customViews];
  const boardTransitionKey = `${viewMode}-${service}-${quickFilter}-${advisorId}-${activeViewId}`;

  return (
    <AppShell
      serviceCounts={serviceCounts}
      untouchedCount={untouchedCount}
      handoverCount={handoverCount}
      overdueCount={overdueCount}
      onUserLoaded={setCurrentUser}
      onSelectLead={(id) => selectLead(id)}
      onAddLead={() => setAddOpen(true)}
    >
      <div
        className={`flex flex-1 flex-col ${
          viewMode === "kanban"
            ? "h-[calc(100dvh-57px)] overflow-hidden lg:h-dvh"
            : "min-h-full"
        }`}
      >
        {/* Top Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-3.5">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative w-full max-w-[260px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setActiveViewId("");
                }}
                placeholder="Search leads"
                aria-label="Search leads"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-1.5 pl-9 pr-3 text-[14px] outline-none focus:border-[var(--bg-obsidian)] focus:bg-[var(--bg-canvas)]"
              />
            </div>

            {/* Service Segmented Switcher */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => {
                  setService("ALL");
                  setActiveViewId("");
                }}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                  service === "ALL"
                    ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                All
              </button>
              {SERVICE_LIST.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    setService(s.key);
                    setActiveViewId("");
                  }}
                  className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                    service === s.key
                      ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <SelectDropdown
                value={advisorId}
                onChange={(val) => {
                  setAdvisorId(val);
                  setActiveViewId("");
                }}
                ariaLabel="Filter by advisor"
                size="sm"
                tone="subtle"
                align="right"
                options={[
                  { value: "ALL", label: "All advisors" },
                  ...advisors
                    .filter((a) => a.role !== "admin" && a.active !== false)
                    .map((a) => ({
                      value: String(a.id),
                      label: a.name,
                      dotColor: a.avatarColor,
                    })),
                ]}
              />
            )}

            <div className="flex rounded-lg bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                  viewMode === "kanban"
                    ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                  viewMode === "table"
                    ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Table
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[14px] font-medium text-white hover:opacity-90"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Add lead
            </button>
          </div>
        </div>

        {/* Saved Views Tab Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {allViews.map((v) => {
              const active = activeViewId === v.id;
              return (
                <div
                  key={v.id}
                  className={`inline-flex items-center rounded-lg border text-[12px] font-medium transition-colors ${
                    active
                      ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                      : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applySavedView(v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1"
                  >
                    <span>{v.label}</span>
                    {!loading && typeof builtinCounts[v.id] === "number" && (
                      <span
                        className={`tabular-nums rounded px-1 py-0 text-[11px] ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-[var(--bg-canvas)] text-[var(--text-muted)]"
                        }`}
                      >
                        {builtinCounts[v.id]}
                      </span>
                    )}
                  </button>
                  {!v.builtin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedView(v.id)}
                      aria-label={`Remove saved view ${v.label}`}
                      className={`pr-2 pl-0.5 opacity-70 hover:opacity-100`}
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {!pinningView ? (
            <button
              type="button"
              onClick={() => setPinningView(true)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.5} />
              Pin current view
            </button>
          ) : (
            <form onSubmit={handleSaveCurrentView} className="flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={newViewLabel}
                onChange={(e) => setNewViewLabel(e.target.value)}
                placeholder="View name (e.g. Malayalam Work)"
                className="rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[12px] outline-none focus:border-[var(--bg-obsidian)]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--bg-obsidian)] px-2.5 py-1 text-[12px] font-medium text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinningView(false);
                  setNewViewLabel("");
                }}
                className="rounded-lg px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {/* Telemetry Cards Strip */}
        <section
          aria-label="Pipeline telemetry"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-6 py-4"
        >
          {loading ? (
            <PipelineTelemetrySkeleton />
          ) : (() => {
            const activeInView = filteredLeads.filter((l) => l.stage !== "Lost");
            const useServerStageCounts =
              Boolean(pipelineSummary?.stageCounts) &&
              quickFilter !== "HANDOVER" &&
              quickFilter !== "MISSING_DOCS";

            let activeCasesCount = activeInView.length;
            let intakeInView = activeInView.filter((l) => l.stage === "New Lead").length;
            let reviewInView = activeInView.filter(
              (l) =>
                l.stage === "Qualified / Assessment" ||
                l.stage === "Docs & Application" ||
                l.stage === "Processing / Filed"
            ).length;

            if (useServerStageCounts && pipelineSummary?.stageCounts) {
              const sc = pipelineSummary.stageCounts;
              const serverTotal = Object.values(sc).reduce((sum, n) => sum + n, 0);
              const serverLost = sc["Lost"] ?? 0;
              activeCasesCount = Math.max(0, serverTotal - serverLost);
              intakeInView = sc["New Lead"] ?? 0;
              reviewInView =
                (sc["Qualified / Assessment"] ?? 0) +
                (sc["Docs & Application"] ?? 0) +
                (sc["Processing / Filed"] ?? 0);
            }

            const activeWorkInView = Math.max(
              0,
              activeCasesCount - intakeInView - reviewInView
            );
            const pendingInView = activeInView.reduce(
              (sum, l) => sum + (l.dealValueAed || 0),
              0
            );
            const slaMeasured = filteredLeads.filter(
              (l) => l.firstContactedAt || l.slaBreached
            ).length;
            const slaOnTime = filteredLeads.filter(
              (l) => l.firstContactedAt && !l.slaBreached
            ).length;
            return (
              <PipelineTelemetryCards
                weeklyLeads={weeklyLeads}
                slaCompliancePct={slaCompliancePct}
                slaOnTimeCount={slaOnTime}
                slaTotalCount={slaMeasured}
                activeCasesCount={activeCasesCount}
                activeWorkCount={activeWorkInView}
                intakeCount={intakeInView}
                reviewCount={reviewInView}
                retainersCollectedAed={retainersCollectedAed}
                pendingAed={pendingInView}
                activeCasesHref="/tasks"
                retainersHref="/reports"
              />
            );
          })()}
        </section>

        {/* Kanban Board or Table View */}
        {loading ? (
          viewMode === "kanban" ? (
            <KanbanBoardSkeleton columns={columns.length} />
          ) : (
            <div className="px-6 py-6">
              <div className="table-wrapper rounded-2xl border border-[var(--border-hairline)] p-4">
                <table>
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] text-[13px] text-[var(--text-muted)]">
                      <th className="py-2.5 pr-4 font-medium">Client</th>
                      <th className="py-2.5 px-3 font-medium">Service</th>
                      <th className="py-2.5 px-3 font-medium">Stage</th>
                      <th className="py-2.5 px-3 font-medium">Corridor</th>
                      <th className="py-2.5 px-3 font-medium">Advisor</th>
                      <th className="py-2.5 px-3 font-medium">Docs</th>
                      <th className="py-2.5 pl-3 text-right font-medium">Collected</th>
                    </tr>
                  </thead>
                  <TableRowsSkeleton rows={7} cols={7} hasSelectCols />
                </table>
              </div>
            </div>
          )
        ) : viewMode === "kanban" ? (
          <div
            ref={kanbanScrollRef}
            key={boardTransitionKey}
            onDragOver={(e) => {
              e.preventDefault();
              dragPointerXRef.current = e.clientX;
            }}
            className="animate-fade-in kanban-scroll flex min-h-0 flex-1 overflow-y-hidden px-6 pt-5 pb-3"
          >
            <div className="flex h-full min-w-max flex-1 gap-4">
              {columns.map((col) => {
                const colLeads = filteredLeads.filter(
                  (l) => mapStageToUnified(l.stage) === col
                );

                return (
                  <div
                    key={col}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragLeadId !== null) {
                        const targetLead = leads.find((x) => x.id === dragLeadId);
                        if (targetLead) moveLeadToStage(targetLead, col);
                        setDragLeadId(null);
                      }
                    }}
                    className="flex h-full w-[276px] shrink-0 flex-col gap-3"
                  >
                    <div className="flex shrink-0 items-center justify-between px-1">
                      <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                        {col}
                      </h2>
                      <span className="tabular-nums inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[13px] text-[var(--text-secondary)]">
                        {pipelineSummary?.stageCounts?.[col] ?? colLeads.length}
                        <ArrowUpDown className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.5} />
                      </span>
                    </div>

                    <div className="scrollbar-hover-only flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-[var(--bg-subtle)] p-2">
                      {colLeads.slice(0, columnLimits[col] ?? 40).map((card) => {
                        const isSelected = selectedLeadId === card.id;
                        const liveSla = getLiveSlaState(
                          card.createdAt,
                          card.firstContactedAt,
                          nowMs,
                          card.stage
                        );
                        const ServiceIcon = SERVICE_ICONS[card.service];
                        const corridorDisplay = card.corridor.replace(/\s*->\s*/g, " → ");
                        const hasTopBadge = Boolean(card.handoverPending || liveSla.active);
                        return (
                          <article
                            key={card.id}
                            draggable
                            onDragStart={() => setDragLeadId(card.id)}
                            onClick={() => selectLead(card.id)}
                            className={`animate-card-in cursor-pointer rounded-xl border p-3.5 transition-all duration-200 ease-out ${
                              isSelected
                                ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white shadow-sm"
                                : card.handoverPending
                                ? "border-amber-300/90 bg-amber-50/45 text-[var(--text-primary)] hover:-translate-y-[1px] hover:border-amber-400 hover:shadow-xs"
                                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:-translate-y-[1px] hover:border-[var(--border-strong)] hover:shadow-xs"
                            }`}
                          >
                            {hasTopBadge ? (
                              <>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    {card.handoverPending && (
                                      <span
                                        title="Transferred to you — log a follow-up to clear"
                                        className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                          isSelected
                                            ? "bg-amber-400/25 text-amber-200"
                                            : "border border-amber-300/80 bg-amber-100/80 text-amber-800"
                                        }`}
                                      >
                                        Handover{card.transferredFrom ? ` · from ${card.transferredFrom}` : ""}
                                      </span>
                                    )}
                                    {liveSla.active && (
                                      <span
                                        title={
                                          liveSla.breached
                                            ? "15m SLA breached"
                                            : "Live 15m SLA countdown"
                                        }
                                        className={`tabular-nums inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                          isSelected
                                            ? "bg-white/15 text-white"
                                            : liveSla.breached
                                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                            : liveSla.warning
                                            ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                                            : "bg-[var(--bg-band)] text-[var(--text-secondary)]"
                                        }`}
                                      >
                                        <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                                        <span className="truncate">{liveSla.label}</span>
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    title={card.advisor?.name ? `Assigned to ${card.advisor.name}` : card.fullName}
                                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                                      isSelected
                                        ? "bg-white/15 text-white"
                                        : "bg-blue-50 text-blue-600"
                                    }`}
                                  >
                                    {leadInitials(card.fullName)}
                                  </span>
                                </div>
                                <h3 className="mt-2 break-words text-[15px] font-semibold leading-snug tracking-[-0.01em]">
                                  {card.fullName}
                                </h3>
                              </>
                            ) : (
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug tracking-[-0.01em]">
                                  {card.fullName}
                                </h3>
                                <span
                                  title={card.advisor?.name ? `Assigned to ${card.advisor.name}` : card.fullName}
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                                    isSelected
                                      ? "bg-white/15 text-white"
                                      : "bg-blue-50 text-blue-600"
                                  }`}
                                >
                                  {leadInitials(card.fullName)}
                                </span>
                              </div>
                            )}

                            {/* Attribute Pills: Service, Corridor, Language */}
                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                  isSelected
                                    ? "bg-white/15 text-white"
                                    : "bg-indigo-50 text-indigo-700"
                                }`}
                              >
                                <ServiceIcon className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                                {SERVICES[card.service].shortLabel}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                  isSelected
                                    ? "bg-white/15 text-white"
                                    : "bg-sky-50 text-sky-700"
                                }`}
                              >
                                <ArrowLeftRight className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                                {corridorDisplay}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                  isSelected
                                    ? "bg-white/15 text-white"
                                    : "bg-emerald-50 text-emerald-700"
                                }`}
                              >
                                <Languages className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                                {card.language}
                              </span>
                            </div>

                            {isSelected && (
                              <div className="mt-3 space-y-1 border-t border-white/15 pt-2.5 text-[12px] text-white/80">
                                {isAdmin && <div>{card.campaignName}</div>}
                                <div>
                                  Advisor: {card.advisor?.name || "Unassigned"}
                                </div>
                              </div>
                            )}

                            {/* Footer: Date + Activity / Docs */}
                            <div
                              className={`mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-[11.5px] tabular-nums ${
                                isSelected
                                  ? "border-white/15 text-white/75"
                                  : "border-[var(--border-hairline)] text-[var(--text-muted)]"
                              }`}
                            >
                              <span
                                title={new Date(card.createdAt).toLocaleString()}
                                className="inline-flex items-center gap-1 truncate"
                              >
                                <Calendar className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                                <span className="truncate">
                                  {formatShortDateTime(card.createdAt, nowMs)}
                                  {formatAgeShort(card.createdAt, nowMs)
                                    ? ` · ${formatAgeShort(card.createdAt, nowMs)}`
                                    : ""}
                                </span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2.5">
                                <span className="inline-flex items-center gap-1">
                                  <MessageSquare className="h-3 w-3" strokeWidth={1.5} />
                                  {card.activityCount}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <FileText className="h-3 w-3" strokeWidth={1.5} />
                                  {card.docSummary.verified}/{card.docSummary.total}
                                </span>
                              </span>
                            </div>
                          </article>
                        );
                      })}
                      {(colLeads.length > (columnLimits[col] ?? 40) ||
                        (pipelineSummary?.stageCounts?.[col] ?? 0) > colLeads.length) && (
                        <button
                          type="button"
                          disabled={Boolean(loadingMoreCols[col])}
                          onClick={() => {
                            if (colLeads.length > (columnLimits[col] ?? 40)) {
                              setColumnLimits((prev) => ({
                                ...prev,
                                [col]: (prev[col] ?? 40) + 40,
                              }));
                            } else {
                              handleLoadMoreStage(col, colLeads.length);
                            }
                          }}
                          className="w-full rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-band)] hover:text-[var(--text-primary)] disabled:opacity-50"
                        >
                          {loadingMoreCols[col]
                            ? "Loading..."
                            : `Show more (${Math.max(colLeads.length, pipelineSummary?.stageCounts?.[col] ?? colLeads.length) - Math.min(colLeads.length, columnLimits[col] ?? 40)} remaining)`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div key={boardTransitionKey} className="animate-fade-in px-6 py-6">
            <div
              tabIndex={0}
              role="region"
              aria-label="Pipeline leads table"
              className="table-wrapper rounded-2xl border border-[var(--border-hairline)] p-4"
            >
              <table>
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-[13px] text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4 font-medium">Client</th>
                    <th className="py-2.5 px-3 font-medium">Added</th>
                    <th className="py-2.5 px-3 font-medium">Service</th>
                    <th className="py-2.5 px-3 font-medium">Stage</th>
                    <th className="py-2.5 px-3 font-medium">Corridor</th>
                    <th className="py-2.5 px-3 font-medium">Advisor</th>
                    <th className="py-2.5 px-3 font-medium">Docs</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {filteredLeads.slice(0, tableLimit).map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => selectLead(l.id)}
                      className="cursor-pointer"
                    >
                      <th className="py-3 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{l.fullName}</span>
                          {l.handoverPending && (
                            <span className="rounded-full border border-amber-300/80 bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              Handover{l.transferredFrom ? ` · ${l.transferredFrom}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-normal text-[var(--text-muted)]">
                          {l.phone}
                        </div>
                      </th>
                      <td data-label="Added" className="py-3 px-3 tabular-nums text-[12px] text-[var(--text-secondary)]">
                        <div>{formatShortDateTime(l.createdAt, nowMs)}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatAgeShort(l.createdAt, nowMs)}
                        </div>
                      </td>
                      <td data-label="Service" className="py-3 px-3">
                        {SERVICES[l.service].label}
                      </td>
                      <td
                        data-label="Stage"
                        className="py-2.5 px-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <SelectDropdown
                          ariaLabel={`Stage for ${l.fullName}`}
                          value={l.stage}
                          size="xs"
                          tone="subtle"
                          onChange={(val) => moveLeadToStage(l, val)}
                          options={SERVICES[l.service].stages.map((st) => ({
                            value: st,
                            label: st,
                          }))}
                        />
                      </td>
                      <td data-label="Corridor" className="py-3 px-3">
                        {l.corridor}
                      </td>
                      <td
                        data-label="Advisor"
                        className="py-2.5 px-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isAdmin ? (
                          <SelectDropdown
                            ariaLabel={`Advisor for ${l.fullName}`}
                            value={l.assignedAdvisorId ? String(l.assignedAdvisorId) : ""}
                            size="xs"
                            tone="subtle"
                            onChange={(val) => {
                              const nextAdv = val ? Number(val) : null;
                              const advName =
                                advisors.find((a) => a.id === nextAdv)?.name ||
                                "Unassigned";
                              commitLeadPatch(
                                l,
                                { assignedAdvisorId: nextAdv },
                                `${l.fullName} assigned to ${advName}`,
                                { assignedAdvisorId: l.assignedAdvisorId }
                              );
                            }}
                            options={[
                              { value: "", label: "Unassigned" },
                              ...advisors
                                .filter((a) => a.role !== "admin" && a.active !== false)
                                .map((a) => ({
                                  value: String(a.id),
                                  label: a.name,
                                  dotColor: a.avatarColor,
                                })),
                            ]}
                          />
                        ) : (
                          l.advisor?.name || "Unassigned"
                        )}
                      </td>
                      <td data-label="Docs" className="py-3 px-3 tabular-nums">
                        {l.docSummary.verified}/{l.docSummary.total}
                      </td>
                      <td
                        data-label="Collected"
                        className="tabular-nums py-3 pl-3 text-right font-medium"
                      >
                        {formatAed(l.retainerPaidAed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(filteredLeads.length > tableLimit || totalMatching > leads.length) && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => {
                    if (filteredLeads.length > tableLimit) {
                      setTableLimit((n) => n + 50);
                    } else {
                      handleLoadMoreServer();
                      setTableLimit((n) => n + 150);
                    }
                  }}
                  className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                >
                  {loadingMore
                    ? "Loading..."
                    : `Load more (${Math.max(filteredLeads.length, totalMatching) - Math.min(tableLimit, filteredLeads.length)} remaining)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Stage-Gate Retainer / Document Warning Modal */}
      {stageGate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Stage gate check"
          className="animate-fade-only fixed inset-0 z-[85] flex items-center justify-center bg-black/35 px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setStageGate(null);
          }}
        >
          <div className="animate-modal-in w-full max-w-[420px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]"
                strokeWidth={1.75}
              />
              <div>
                <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  {stageGate.kind === "RETAINER"
                    ? `Record retainer for ${stageGate.lead.fullName}`
                    : `${stageGate.lead.docSummary.missing} missing document(s)`}
                </h3>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                  {stageGate.kind === "RETAINER"
                    ? `Moving to "${stageGate.targetStage}" updates revenue & ROAS. Confirm the AED retainer collected.`
                    : `${stageGate.lead.fullName} still has ${stageGate.lead.docSummary.missing} missing checklist item(s) before "${stageGate.targetStage}".`}
                </p>
              </div>
            </div>

            {stageGate.kind === "RETAINER" && (
              <div className="mt-4">
                <label
                  htmlFor="stage-gate-retainer"
                  className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Collected (AED)
                </label>
                <input
                  id="stage-gate-retainer"
                  type="number"
                  min={1}
                  autoFocus
                  placeholder="Enter amount collected in AED"
                  value={stageGate.retainerInput}
                  onChange={(e) =>
                    setStageGate((prev) =>
                      prev ? { ...prev, retainerInput: e.target.value } : null
                    )
                  }
                  className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
                />
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStageGate(null)}
                className="rounded-lg border border-[var(--border-strong)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  stageGate.kind === "RETAINER" &&
                  !(Number(stageGate.retainerInput) > 0)
                }
                onClick={() => {
                  const gate = stageGate;
                  if (gate.kind === "RETAINER") {
                    const amount = Number(gate.retainerInput) || 0;
                    if (amount <= 0) return;
                    setStageGate(null);
                    commitLeadPatch(
                      gate.lead,
                      { stage: gate.targetStage, retainerPaidAed: amount },
                      `${gate.lead.fullName} moved to ${gate.targetStage} (${formatAed(amount)})`,
                      {
                        stage: gate.lead.stage,
                        retainerPaidAed: gate.lead.retainerPaidAed,
                      }
                    );
                  } else {
                    setStageGate(null);
                    moveLeadToStage(gate.lead, gate.targetStage, true);
                  }
                }}
                className="rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {stageGate.kind === "RETAINER" ? "Save & move" : "Move anyway"}
              </button>
            </div>
          </div>
        </div>
      )}

      <AddLeadModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => loadData(true)}
        onOpenExistingLead={(id) => selectLead(id)}
        existingLeads={visibleLeads}
        defaultService={service === "ALL" ? "STUDY" : service}
      />
      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        leadIds={filteredLeadIds}
        onNavigateLead={(id) => selectLead(id)}
        onOptimisticDelete={(id) =>
          setHiddenLeadIds((prev) => new Set(prev).add(id))
        }
        onCancelDelete={(id) =>
          setHiddenLeadIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          })
        }
        onClose={() => selectLead(null)}
        onUpdated={() => loadData(true)}
      />
    </AppShell>
  );
}

export default function PipelinePage() {
  return (
    <Suspense fallback={<KanbanBoardSkeleton />}>
      <PipelineContent />
    </Suspense>
  );
}
