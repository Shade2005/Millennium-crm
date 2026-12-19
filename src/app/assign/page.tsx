"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Shuffle,
  Check,
  Clock,
  Trash2,
  ShieldCheck,
  X,
  Upload,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { TableRowsSkeleton } from "@/components/Skeletons";
import { useToast } from "@/components/ToastProvider";
import { useLiveClock } from "@/lib/useLiveSla";
import {
  SERVICE_LIST,
  SERVICES,
  UNIFIED_STAGES,
  type ServiceKey,
} from "@/lib/domain";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function isSameLocalDay(iso: string, nowMs: number): boolean {
  if (!nowMs) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date(nowMs);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function formatArrivalAge(iso: string, nowMs: number): string {
  if (!nowMs) return "";
  const created = new Date(iso);
  if (Number.isNaN(created.getTime())) return "";
  const diffMs = Math.max(0, nowMs - created.getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return created.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatExactTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface PendingLeadRow {
  id: number;
  fullName: string;
  phone: string;
  service: ServiceKey;
  corridor: string;
  language: string;
  campaignName: string;
  notes: string;
  assignedAdvisorId: number | null;
  createdAt: string;
  submittedBy: {
    id: number;
    name: string;
    title: string;
    avatarColor: string;
  } | null;
}

interface AssignSummaryDTO {
  total: number;
  unassigned: number;
  unassignedManual: number;
  unassignedMeta: number;
  unassignedCsv: number;
  originAll: number;
  originMeta: number;
  originCsv: number;
  byId: Record<string, number>;
  totalAll: number;
  totalUnassigned: number;
  todayTotal: number;
  todayUnassigned: number;
  totalById: Record<string, number>;
  todayById: Record<string, number>;
}

export default function AssignLeadsPage() {
  const { toast } = useToast();
  const autoAssignRefreshRef = useRef<Set<number>>(new Set());

  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [totalMatching, setTotalMatching] = useState<number>(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [assignSummary, setAssignSummary] = useState<AssignSummaryDTO | null>(null);
  const hasActiveAutoAssignTimer = useMemo(
    () => leads.some((l) => !l.assignedAdvisorId && Boolean(l.autoAssignAt)),
    [leads]
  );
  const nowMs = useLiveClock(hasActiveAutoAssignTimer ? 1000 : 30_000);
  const [pendingLeads, setPendingLeads] = useState<PendingLeadRow[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [importingCsv, setImportingCsv] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadTargetAdvisorId, setUploadTargetAdvisorId] = useState<string>("");
  const [autoAssigningId, setAutoAssigningId] = useState<number | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [hiddenLeadIds, setHiddenLeadIds] = useState<Set<number>>(new Set());

  // Filters
  const [originFilter, setOriginFilter] = useState<"ALL" | "META" | "MANUAL_CSV">("ALL");
  const [advisorFilter, setAdvisorFilter] = useState<string>("ALL");
  const [serviceFilter, setServiceFilter] = useState<ServiceKey | "ALL">("ALL");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [timeFilter, setTimeFilter] = useState<"ALL" | "TODAY" | "24H" | "7D">("ALL");
  const [sortBy, setSortBy] = useState<"QUEUE" | "NEWEST">("NEWEST");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [togglingPresenceId, setTogglingPresenceId] = useState<number | null>(null);
  const [bulkPresenceWorking, setBulkPresenceWorking] = useState(false);
  const [autoAwayEnabled, setAutoAwayEnabled] = useState(true);

  // Bulk selection & drag state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkAdvisorId, setBulkAdvisorId] = useState<string>("");
  const [bulkWorking, setBulkWorking] = useState(false);

  const [draggingLeadId, setDraggingLeadId] = useState<number | null>(null);
  const [dragOverAdvisorKey, setDragOverAdvisorKey] = useState<string | null>(null);
  const [dragOverRowId, setDragOverRowId] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const buildLeadsQuery = useCallback(
    (offset = 0) => {
      const p = new URLSearchParams();
      p.set("includeAssignSummary", "1");
      p.set("limit", "50");
      p.set("offset", String(offset));
      p.set("sort", sortBy);
      if (originFilter !== "ALL") p.set("origin", originFilter);
      if (advisorFilter !== "ALL") p.set("advisorId", advisorFilter);
      if (serviceFilter !== "ALL") p.set("service", serviceFilter);
      if (stageFilter !== "ALL") p.set("stage", stageFilter);
      if (timeFilter !== "ALL") p.set("timeFilter", timeFilter);
      if (debouncedSearch) p.set("search", debouncedSearch);
      return `/api/leads?${p.toString()}`;
    },
    [
      originFilter,
      advisorFilter,
      serviceFilter,
      stageFilter,
      timeFilter,
      sortBy,
      debouncedSearch,
    ]
  );

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [lRes, aRes, pRes, avRes] = await Promise.all([
          fetch(buildLeadsQuery(0)),
          fetch("/api/advisors"),
          fetch("/api/leads/pending"),
          fetch("/api/advisors/availability"),
        ]);
        const [lJson, aJson, pJson, avJson] = await Promise.all([
          lRes.json(),
          aRes.json(),
          pRes.ok ? pRes.json() : Promise.resolve({ pendingLeads: [] }),
          avRes.ok ? avRes.json() : Promise.resolve({ schedule: { enabled: true } }),
        ]);
        const advList: AdvisorDTO[] = aJson.advisors ?? [];
        setLeads(lJson.leads ?? []);
        setTotalMatching(
          typeof lJson.totalMatching === "number"
            ? lJson.totalMatching
            : (lJson.leads ?? []).length
        );
        if (lJson.assignSummary) {
          setAssignSummary(lJson.assignSummary);
        }
        setPendingLeads(pJson.pendingLeads ?? []);
        setAdvisors(advList);
        if (avJson?.schedule && typeof avJson.schedule.enabled === "boolean") {
          setAutoAwayEnabled(avJson.schedule.enabled);
        }
        setBulkAdvisorId((prev) => {
          if (prev) return prev;
          const firstSales = advList.find((a) => a.role !== "admin" && a.active);
          return firstSales ? String(firstSales.id) : "";
        });
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [buildLeadsQuery]
  );

  async function handleLoadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(buildLeadsQuery(leads.length));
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

  async function handlePendingDecision(
    pending: PendingLeadRow,
    action: "APPROVE" | "REJECT"
  ) {
    setVerifyingId(pending.id);
    try {
      const res = await fetch("/api/leads/pending", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: pending.id, action }),
      });
      if (!res.ok) {
        toast({ message: "Could not process verification", tone: "danger" });
        return;
      }
      setPendingLeads((prev) => prev.filter((x) => x.id !== pending.id));
      toast({
        message:
          action === "APPROVE"
            ? `Approved ${pending.fullName} — now live in pipeline`
            : `Rejected and removed ${pending.fullName}`,
        tone: action === "APPROVE" ? "success" : "default",
      });
      await loadAll(true);
    } catch {
      toast({ message: "Network error verifying lead", tone: "danger" });
    } finally {
      setVerifyingId(null);
    }
  }

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onSync = () => loadAll(true);
    window.addEventListener("crm:leads-changed", onSync);
    return () => window.removeEventListener("crm:leads-changed", onSync);
  }, [loadAll]);

  // Automatically trigger backend auto-assignment when any lead's 45s window hits 0s
  useEffect(() => {
    if (nowMs === 0) return;
    const expiredIds = leads
      .filter(
        (l) =>
          !l.assignedAdvisorId &&
          l.autoAssignAt &&
          new Date(l.autoAssignAt).getTime() <= nowMs &&
          !autoAssignRefreshRef.current.has(l.id)
      )
      .map((l) => l.id);

    if (expiredIds.length > 0) {
      expiredIds.forEach((id) => autoAssignRefreshRef.current.add(id));
      loadAll(true);
    }
  }, [leads, nowMs, loadAll]);

  const salesAdvisors = useMemo(
    () => advisors.filter((a) => a.role !== "admin" && a.active),
    [advisors]
  );

  const awayAdvisorIds = useMemo(
    () => new Set(salesAdvisors.filter((a) => a.onDuty === false).map((a) => a.id)),
    [salesAdvisors]
  );

  const visibleLeads = useMemo(
    () => leads.filter((l) => !hiddenLeadIds.has(l.id)),
    [leads, hiddenLeadIds]
  );

  const todayLeadCount = assignSummary?.todayTotal ?? 0;

  const advisorCounts = useMemo(() => {
    const byId = new Map<number, number>();
    const totalById = new Map<number, number>();
    const todayById = new Map<number, number>();

    if (assignSummary) {
      for (const [k, v] of Object.entries(assignSummary.byId)) {
        byId.set(Number(k), v);
      }
      for (const [k, v] of Object.entries(assignSummary.totalById)) {
        totalById.set(Number(k), v);
      }
      for (const [k, v] of Object.entries(assignSummary.todayById)) {
        todayById.set(Number(k), v);
      }
    }

    return {
      total: assignSummary?.total ?? visibleLeads.length,
      unassigned: assignSummary?.unassigned ?? 0,
      unassignedManual: assignSummary?.unassignedManual ?? 0,
      byId,
      totalAll: assignSummary?.totalAll ?? visibleLeads.length,
      totalUnassigned: assignSummary?.totalUnassigned ?? 0,
      todayUnassigned: assignSummary?.todayUnassigned ?? 0,
      totalById,
      todayById,
    };
  }, [assignSummary, visibleLeads.length]);

  const originCounts = useMemo(
    () => ({
      all: assignSummary?.originAll ?? visibleLeads.length,
      meta: assignSummary?.originMeta ?? 0,
      manualCsv: assignSummary?.originCsv ?? 0,
    }),
    [assignSummary, visibleLeads.length]
  );

  // Leads are already filtered, sorted, and paginated on Supabase; keep visibleLeads for optimistic hide/delete
  const filteredLeads = visibleLeads;
  const paginatedLeads = visibleLeads;

  const allFilteredSelected =
    filteredLeads.length > 0 &&
    filteredLeads.every((l) => selectedIds.has(l.id));

  function toggleSelectAll() {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const l of filteredLeads) next.delete(l.id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const l of filteredLeads) next.add(l.id);
        return next;
      });
    }
  }

  function toggleRow(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function assignSingleLead(leadId: number, targetAdvisorId: number | null) {
    const targetLead = leads.find((l) => l.id === leadId);
    if (!targetLead || targetLead.assignedAdvisorId === targetAdvisorId) return;

    const prevLeads = leads;
    const advObj = advisors.find((a) => a.id === targetAdvisorId) ?? null;
    const targetName = advObj?.name || "Unassigned";

    setLeads((cur) =>
      cur.map((l) =>
        l.id === leadId
          ? {
              ...l,
              assignedAdvisorId: targetAdvisorId,
              autoAssignAt: null,
              advisor: advObj
                ? {
                    id: advObj.id,
                    name: advObj.name,
                    title: advObj.title,
                    avatarColor: advObj.avatarColor,
                  }
                : null,
            }
          : l
      )
    );

    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedAdvisorId: targetAdvisorId }),
      });
      if (!res.ok) {
        setLeads(prevLeads);
        toast({ message: "Could not reassign lead", tone: "danger" });
        return;
      }
      toast({
        message: `${targetLead.fullName} → ${targetName}`,
        tone: "success",
      });
      loadAll(true);
    } catch {
      setLeads(prevLeads);
      toast({ message: "Network error assigning lead", tone: "danger" });
    }
  }

  async function handleBulkAssign() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const targetId = bulkAdvisorId ? Number(bulkAdvisorId) : null;
    setBulkWorking(true);
    try {
      const res = await fetch("/api/leads/bulk-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: ids, assignedAdvisorId: targetId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ message: data.error || "Bulk assign failed", tone: "danger" });
        return;
      }
      toast({
        message: `Assigned ${data.updatedCount} lead(s) to ${data.advisorName}`,
        tone: "success",
      });
      setSelectedIds(new Set());
      await loadAll(true);
    } finally {
      setBulkWorking(false);
    }
  }

  async function handleSetAllPresence(onDuty: boolean) {
    setBulkPresenceWorking(true);
    try {
      const res = await fetch("/api/advisors/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: onDuty ? "mark_all_present" : "mark_all_away",
        }),
      });
      if (!res.ok) {
        toast({ message: "Could not update team availability", tone: "danger" });
        return;
      }
      setAdvisors((cur) =>
        cur.map((a) => (a.role !== "admin" ? { ...a, onDuty } : a))
      );
      toast({
        message: onDuty
          ? "All advisors marked Present — ready for assignment"
          : "All advisors marked Away — incoming leads will go to Unassigned",
        tone: "success",
      });
    } catch {
      toast({ message: "Network error updating team availability", tone: "danger" });
    } finally {
      setBulkPresenceWorking(false);
    }
  }

  async function handleToggleAutoAway() {
    const next = !autoAwayEnabled;
    setAutoAwayEnabled(next);
    try {
      const res = await fetch("/api/advisors/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!res.ok) {
        setAutoAwayEnabled(!next);
        toast({ message: "Could not update 6:00 PM Auto-Away setting", tone: "danger" });
        return;
      }
      toast({
        message: next
          ? "Auto-Away enabled: all advisors will turn Away at 6:00 PM Dubai time"
          : "Auto-Away at 6:00 PM paused",
        tone: "success",
      });
    } catch {
      setAutoAwayEnabled(!next);
      toast({ message: "Network error updating Auto-Away setting", tone: "danger" });
    }
  }

  async function toggleAdvisorPresence(adv: AdvisorDTO) {
    const nextOnDuty = adv.onDuty === false;
    setTogglingPresenceId(adv.id);
    setAdvisors((cur) =>
      cur.map((a) => (a.id === adv.id ? { ...a, onDuty: nextOnDuty } : a))
    );
    try {
      const res = await fetch(`/api/advisors/${adv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onDuty: nextOnDuty }),
      });
      if (!res.ok) {
        setAdvisors((cur) =>
          cur.map((a) => (a.id === adv.id ? { ...a, onDuty: !nextOnDuty } : a))
        );
        toast({ message: "Could not update advisor status", tone: "danger" });
        return;
      }
      toast({
        message: nextOnDuty
          ? `${adv.name} marked Present — receiving auto-assign leads`
          : `${adv.name} marked Away — skipped by auto-assign`,
        tone: "success",
      });
    } catch {
      setAdvisors((cur) =>
        cur.map((a) => (a.id === adv.id ? { ...a, onDuty: !nextOnDuty } : a))
      );
      toast({ message: "Network error updating status", tone: "danger" });
    } finally {
      setTogglingPresenceId(null);
    }
  }

  async function handleEvenDistribute() {
    const ids = Array.from(selectedIds);
    const presentAdvisors = salesAdvisors.filter((a) => a.onDuty !== false);
    if (ids.length === 0) return;
    if (presentAdvisors.length === 0) {
      toast({
        message: "No advisors are marked Present. Mark at least one Present first.",
        tone: "danger",
      });
      return;
    }
    setBulkWorking(true);
    try {
      // Group selected IDs round-robin across present sales advisors
      const buckets = new Map<number, number[]>();
      ids.forEach((id, idx) => {
        const adv = presentAdvisors[idx % presentAdvisors.length];
        const list = buckets.get(adv.id) ?? [];
        list.push(id);
        buckets.set(adv.id, list);
      });

      await Promise.all(
        Array.from(buckets.entries()).map(([advId, bucketIds]) =>
          fetch("/api/leads/bulk-assign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              leadIds: bucketIds,
              assignedAdvisorId: advId,
            }),
          })
        )
      );

      toast({
        message: `Distributed ${ids.length} lead(s) evenly across ${presentAdvisors.length} present advisor(s)`,
        tone: "success",
      });
      setSelectedIds(new Set());
      await loadAll(true);
    } catch {
      toast({ message: "Could not distribute leads", tone: "danger" });
    } finally {
      setBulkWorking(false);
    }
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${ids.length} selected lead(s)? This cannot be undone.`
      )
    ) {
      return;
    }

    setBulkWorking(true);
    try {
      const res = await fetch("/api/leads/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ message: data.error || "Failed to delete leads", tone: "danger" });
        return;
      }
      toast({
        message: `Deleted ${data.deletedCount} lead(s)`,
        tone: "success",
      });
      setSelectedIds(new Set());
      await loadAll(true);
    } catch {
      toast({ message: "Network error deleting leads", tone: "danger" });
    } finally {
      setBulkWorking(false);
    }
  }

  function handleDeleteSingleLead(lead: LeadSummaryDTO) {
    const deletedId = lead.id;
    const deletedName = lead.fullName;
    let cancelled = false;

    setHiddenLeadIds((prev) => new Set(prev).add(deletedId));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(deletedId);
      return next;
    });

    const timer = setTimeout(async () => {
      if (cancelled) return;
      await fetch(`/api/leads/${deletedId}`, { method: "DELETE" });
      loadAll(true);
    }, 5000);

    toast({
      message: `Deleted ${deletedName}`,
      countdownText: (s) =>
        `Will permanently delete in ${s} ${s === 1 ? "second" : "seconds"}.`,
      durationMs: 5000,
      onUndo: () => {
        cancelled = true;
        clearTimeout(timer);
        setHiddenLeadIds((prev) => {
          const next = new Set(prev);
          next.delete(deletedId);
          return next;
        });
        toast({ message: `Restored ${deletedName}`, tone: "success" });
      },
    });
  }

  async function persistLeadOrder(nextLeads: LeadSummaryDTO[]) {
    setLeads(nextLeads);
    try {
      const res = await fetch("/api/leads/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderedLeadIds: nextLeads.map((l) => l.id),
        }),
      });
      if (!res.ok) {
        toast({ message: "Could not save queue order", tone: "danger" });
      }
    } catch {
      toast({ message: "Network error saving order", tone: "danger" });
    }
  }

  function handleDropOnRow(targetLeadId: number) {
    if (draggingLeadId === null || draggingLeadId === targetLeadId) return;
    const fromIdx = leads.findIndex((l) => l.id === draggingLeadId);
    const toIdx = leads.findIndex((l) => l.id === targetLeadId);
    if (fromIdx < 0 || toIdx < 0) return;

    const copy = [...leads];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    persistLeadOrder(copy);
  }

  function nudgeLead(leadId: number, direction: "up" | "down") {
    const visibleIdx = filteredLeads.findIndex((l) => l.id === leadId);
    if (visibleIdx < 0) return;
    const swapVisibleIdx = direction === "up" ? visibleIdx - 1 : visibleIdx + 1;
    if (swapVisibleIdx < 0 || swapVisibleIdx >= filteredLeads.length) return;

    const neighborId = filteredLeads[swapVisibleIdx].id;
    const idxA = leads.findIndex((l) => l.id === leadId);
    const idxB = leads.findIndex((l) => l.id === neighborId);
    if (idxA < 0 || idxB < 0) return;

    const copy = [...leads];
    [copy[idxA], copy[idxB]] = [copy[idxB], copy[idxA]];
    persistLeadOrder(copy);
  }

  async function handleAutoAssign(leadIds?: number[]) {
    const isSingle = leadIds && leadIds.length === 1;
    if (isSingle) setAutoAssigningId(leadIds[0]);
    else setBulkWorking(true);

    try {
      const res = await fetch("/api/leads/auto-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leadIds ? { leadIds } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ message: data.error || "Auto-assign failed", tone: "danger" });
        return;
      }

      if (data.assignedCount === 0) {
        toast({
          message: "No unassigned leads matched active routing rules.",
          tone: "default",
        });
      } else {
        toast({
          message: `Auto-assigned ${data.assignedCount} lead${data.assignedCount === 1 ? "" : "s"} via routing rules`,
          tone: "success",
        });
      }
      if (!isSingle) setSelectedIds(new Set());
      await loadAll(true);
    } catch {
      toast({ message: "Network error auto-assigning leads", tone: "danger" });
    } finally {
      if (isSingle) setAutoAssigningId(null);
      else setBulkWorking(false);
    }
  }

  async function handleLeadsCsvChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setImportingCsv(true);
    try {
      const targetId = uploadTargetAdvisorId ? Number(uploadTargetAdvisorId) : null;
      const targetName = targetId
        ? salesAdvisors.find((a) => a.id === targetId)?.name || "advisor"
        : "Unassigned";
      const csvText = await file.text();
      const res = await fetch("/api/import/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "leads",
          csvText,
          targetAdvisorId: targetId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ message: data.error || "Failed to import leads CSV", tone: "danger" });
        return;
      }

      const skippedNotes: string[] = [];
      if (data.skippedDuplicateCount > 0) {
        skippedNotes.push(`${data.skippedDuplicateCount} duplicate(s)`);
      }
      if (data.skippedStartupCount > 0) {
        skippedNotes.push(`${data.skippedStartupCount} Startup/Company Formation`);
      }
      const skippedMsg =
        skippedNotes.length > 0 ? ` (skipped ${skippedNotes.join(", ")})` : "";
      toast({
        message: `Imported ${data.importedCount} leads into ${targetName}${skippedMsg}`,
        tone: data.importedCount > 0 ? "success" : "default",
      });
      setUploadModalOpen(false);
      if (data.importedCount > 0) {
        setOriginFilter("MANUAL_CSV");
        if (targetId) {
          setAdvisorFilter(String(targetId));
        } else {
          setAdvisorFilter("UNASSIGNED");
        }
      }
      await loadAll(true);
    } catch {
      toast({ message: "Network error importing leads CSV", tone: "danger" });
    } finally {
      setImportingCsv(false);
      input.value = "";
    }
  }

  return (
    <AppShell
      requireAdminPage
      onSelectLead={(id) => setSelectedLeadId(id)}
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Page Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="min-w-0 space-y-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Assign & arrange leads
            </h1>
            <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
              Drag leads onto an advisor card to assign, bulk-distribute, or drag rows to re-order queue priority
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                const isTodayNew =
                  timeFilter === "TODAY" && stageFilter === "New Lead";
                if (isTodayNew) {
                  setTimeFilter("ALL");
                  setStageFilter("ALL");
                } else {
                  setTimeFilter("TODAY");
                  setStageFilter("New Lead");
                  setSortBy("NEWEST");
                }
              }}
              className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-[13px] font-medium transition-colors ${
                timeFilter === "TODAY" && stageFilter === "New Lead"
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-emerald-300/80 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <Clock className="h-4 w-4" strokeWidth={1.6} />
              <span>Today&apos;s New ({todayLeadCount})</span>
            </button>
            {advisorCounts.unassignedManual > 0 && (
              <button
                type="button"
                disabled={bulkWorking}
                onClick={() => handleAutoAssign()}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)] px-4 text-[13px] font-medium text-[var(--brand-blue)] transition-colors hover:bg-[var(--brand-blue)] hover:text-white disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.6} />
                <span>Auto Assign All</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--bg-obsidian)] px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <Upload className="h-4 w-4" strokeWidth={1.6} />
              <span>{importingCsv ? "Importing..." : "Upload"}</span>
            </button>
          </div>
        </div>

        {/* Main Source Filter: All Leads vs Meta Leads vs Manual CSV */}
        <div
          role="tablist"
          aria-label="Filter leads by source"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              {
                key: "ALL",
                label: "All Leads",
                count: originCounts.all,
              },
              {
                key: "META",
                label: "Meta Leads",
                count: originCounts.meta,
              },
              {
                key: "MANUAL_CSV",
                label: "Manual CSV",
                count: originCounts.manualCsv,
              },
            ] as const
          ).map((tab) => {
            const active = originFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setOriginFilter(tab.key);
                  setSelectedIds(new Set());
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`tabular-nums rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {tab.count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>

        {/* Pending Admin Verification Queue (Sales Advisor submissions) */}
        {pendingLeads.length > 0 && (
          <section className="rounded-2xl border border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)]/45 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className="h-5 w-5 text-[var(--brand-blue)]"
                  strokeWidth={1.75}
                />
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Pending admin verification ({pendingLeads.length})
                  </h2>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Leads added by Sales Advisors stay hidden until an Admin approves them.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {pendingLeads.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-medium text-[var(--text-primary)]">
                        {p.fullName}
                      </span>
                      <span className="rounded-md bg-[var(--bg-band)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {SERVICES[p.service].shortLabel}
                      </span>
                      <span className="rounded-full bg-[var(--brand-blue-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-blue)]">
                        Submitted by {p.submittedBy?.name || "Sales Advisor"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                      {p.phone} · {p.corridor} · {p.language}
                      {p.notes ? ` · ${p.notes}` : ""}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={verifyingId === p.id}
                      onClick={() => handlePendingDecision(p, "APPROVE")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-blue)] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Verify & approve
                    </button>
                    <button
                      type="button"
                      disabled={verifyingId === p.id}
                      onClick={() => handlePendingDecision(p, "REJECT")}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--status-danger)] hover:brightness-95 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Advisor Drop-Target Strip */}
        <div className="sticky top-0 z-20 -mx-6 border-b border-[var(--border-hairline)]/70 bg-[var(--bg-canvas)]/95 px-6 pt-1 pb-3 backdrop-blur-sm">
          {salesAdvisors.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[var(--text-secondary)]">
                  Team:{" "}
                  <strong className="font-medium text-emerald-700">
                    {salesAdvisors.filter((a) => a.onDuty !== false).length} Present
                  </strong>
                  {awayAdvisorIds.size > 0 && (
                    <>
                      {" · "}
                      <strong className="font-medium text-amber-700">
                        {awayAdvisorIds.size} Away
                      </strong>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleToggleAutoAway}
                  title="Automatically mark all sales advisors Away at 6:00 PM Dubai time every day"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    autoAwayEnabled
                      ? "border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  <Clock className="h-3 w-3" strokeWidth={1.6} />
                  Auto-Away 6:00 PM: {autoAwayEnabled ? "ON" : "OFF"}
                </button>
              </div>
              <div className="flex items-center gap-2">
                {awayAdvisorIds.size > 0 && (
                  <button
                    type="button"
                    disabled={bulkPresenceWorking}
                    onClick={() => handleSetAllPresence(true)}
                    className="rounded-lg border border-emerald-300/80 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Mark All Present
                  </button>
                )}
                {awayAdvisorIds.size < salesAdvisors.length && (
                  <button
                    type="button"
                    disabled={bulkPresenceWorking}
                    onClick={() => handleSetAllPresence(false)}
                    className="rounded-lg border border-amber-300/80 bg-amber-50 px-2.5 py-1 text-[11.5px] font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                  >
                    Mark All Away
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <button
            type="button"
            onClick={() => setAdvisorFilter("ALL")}
            className={`rounded-xl border p-3.5 text-left transition-all duration-150 ${
              advisorFilter === "ALL"
                ? "border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <div className="text-[12px] font-medium opacity-80">
              {timeFilter === "TODAY" ? "Today's leads" : "All leads"}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="tabular-nums text-[22px] font-semibold">
                {advisorCounts.total}
              </span>
              {timeFilter !== "TODAY" && todayLeadCount > 0 ? (
                <span className="tabular-nums text-[11px] font-medium text-emerald-700">
                  +{todayLeadCount} today
                </span>
              ) : advisorCounts.total !== advisorCounts.totalAll ? (
                <span className="tabular-nums text-[11px] opacity-65">
                  of {advisorCounts.totalAll}
                </span>
              ) : null}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setAdvisorFilter("UNASSIGNED")}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverAdvisorKey("UNASSIGNED");
            }}
            onDragLeave={() => setDragOverAdvisorKey(null)}
            onDrop={() => {
              setDragOverAdvisorKey(null);
              if (draggingLeadId !== null) {
                assignSingleLead(draggingLeadId, null);
                setDraggingLeadId(null);
              }
            }}
            className={`rounded-xl border p-3.5 text-left transition-all duration-150 ${
              dragOverAdvisorKey === "UNASSIGNED"
                ? "border-dashed border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] ring-2 ring-[var(--brand-blue)]/25"
                : advisorFilter === "UNASSIGNED"
                ? "border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <div className="text-[12px] font-medium opacity-80">Unassigned</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="tabular-nums text-[22px] font-semibold">
                {advisorCounts.unassigned}
              </span>
              {timeFilter !== "TODAY" && advisorCounts.todayUnassigned > 0 ? (
                <span className="tabular-nums text-[11px] font-medium text-emerald-700">
                  +{advisorCounts.todayUnassigned} today
                </span>
              ) : advisorCounts.unassigned !== advisorCounts.totalUnassigned ? (
                <span className="tabular-nums text-[11px] opacity-65">
                  of {advisorCounts.totalUnassigned}
                </span>
              ) : null}
            </div>
          </button>

          {salesAdvisors.map((adv) => {
            const key = String(adv.id);
            const active = advisorFilter === key;
            const isDropTarget = dragOverAdvisorKey === key;
            const isAway = adv.onDuty === false;
            const count = advisorCounts.byId.get(adv.id) ?? 0;
            const totalCount = advisorCounts.totalById.get(adv.id) ?? 0;
            const todayCount = advisorCounts.todayById.get(adv.id) ?? 0;

            return (
              <div
                key={adv.id}
                role="button"
                tabIndex={0}
                onClick={() => setAdvisorFilter(active ? "ALL" : key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setAdvisorFilter(active ? "ALL" : key);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverAdvisorKey(key);
                }}
                onDragLeave={() => setDragOverAdvisorKey(null)}
                onDrop={() => {
                  setDragOverAdvisorKey(null);
                  if (draggingLeadId !== null) {
                    assignSingleLead(draggingLeadId, adv.id);
                    setDraggingLeadId(null);
                  }
                }}
                className={`cursor-pointer select-none rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  isDropTarget
                    ? "border-dashed border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] ring-2 ring-[var(--brand-blue)]/25"
                    : active
                    ? "border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]"
                    : isAway
                    ? "border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 opacity-75 hover:border-[var(--border-strong)] hover:opacity-100"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium text-white"
                      style={{ backgroundColor: adv.avatarColor }}
                    >
                      {initials(adv.name)}
                    </span>
                    <span className="truncate text-[13px] font-medium">
                      {adv.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={togglingPresenceId === adv.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleAdvisorPresence(adv);
                    }}
                    title={
                      isAway
                        ? "Away — skipped by auto-assign. Click to mark Present"
                        : "Present — receiving auto-assign leads. Click to mark Away"
                    }
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                      isAway
                        ? "border-amber-300/80 bg-amber-50 text-amber-700 hover:bg-amber-100"
                        : "border-emerald-300/80 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isAway ? "bg-amber-500" : "bg-emerald-500"
                      }`}
                    />
                    {isAway ? "Away" : "In"}
                  </button>
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="tabular-nums text-[22px] font-semibold">
                    {count}
                  </span>
                  {timeFilter !== "TODAY" && todayCount > 0 ? (
                    <span className="tabular-nums text-[11px] font-medium text-emerald-700">
                      +{todayCount} today
                    </span>
                  ) : count !== totalCount ? (
                    <span className="tabular-nums text-[11px] opacity-65">
                      of {totalCount}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
          </div>
        </div>

        {/* Filter & Bulk Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search leads..."
                aria-label="Search leads"
                className="h-9 w-[220px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--brand-blue)]"
              />
            </div>

            <SelectDropdown
              value={serviceFilter}
              onChange={(val) => setServiceFilter(val as ServiceKey | "ALL")}
              ariaLabel="Filter by service"
              size="md"
              options={[
                { value: "ALL", label: "All services" },
                ...SERVICE_LIST.map((s) => ({ value: s.key, label: s.label })),
              ]}
            />

            <SelectDropdown
              value={stageFilter}
              onChange={setStageFilter}
              ariaLabel="Filter by stage"
              size="md"
              options={[
                { value: "ALL", label: "All stages" },
                ...UNIFIED_STAGES.map((st) => ({ value: st, label: st })),
              ]}
            />

            <div
              role="group"
              aria-label="Filter by arrival time"
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-[12px]"
            >
              {(
                [
                  { value: "ALL", label: "All time" },
                  {
                    value: "TODAY",
                    label: todayLeadCount > 0 ? `Today (${todayLeadCount})` : "Today",
                  },
                  { value: "24H", label: "24h" },
                  { value: "7D", label: "7d" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTimeFilter(opt.value)}
                  className={`h-full rounded-md px-2.5 font-medium transition-colors ${
                    timeFilter === opt.value
                      ? "bg-[var(--bg-obsidian)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <SelectDropdown
              value={sortBy}
              onChange={(val) => setSortBy(val as "QUEUE" | "NEWEST")}
              ariaLabel="Sort leads"
              size="md"
              options={[
                { value: "QUEUE", label: "Queue order" },
                { value: "NEWEST", label: "Newest first" },
              ]}
            />
          </div>

          {selectedIds.size > 0 && (
            <div className="animate-fade-in flex flex-wrap items-center gap-2.5 border-t border-[var(--border-hairline)] pt-3 w-full">
              <span className="tabular-nums rounded-lg bg-[var(--bg-obsidian)] px-2.5 py-1 text-[12px] font-medium text-white">
                {selectedIds.size} selected
              </span>
              <SelectDropdown
                value={bulkAdvisorId}
                onChange={setBulkAdvisorId}
                ariaLabel="Target advisor for bulk assign"
                size="md"
                options={[
                  { value: "", label: "Unassigned" },
                  ...salesAdvisors.map((a) => ({
                    value: String(a.id),
                    label: a.name,
                    dotColor: a.avatarColor,
                  })),
                ]}
              />
              <button
                type="button"
                disabled={bulkWorking}
                onClick={handleBulkAssign}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-blue)] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                Assign selected
              </button>
              <button
                type="button"
                disabled={bulkWorking}
                onClick={() => handleAutoAssign(Array.from(selectedIds))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)] px-3 py-1.5 text-[13px] font-medium text-[var(--brand-blue)] hover:bg-[var(--brand-blue)] hover:text-white disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
                Auto assign
              </button>
              {salesAdvisors.length > 1 && (
                <button
                  type="button"
                  disabled={bulkWorking}
                  onClick={handleEvenDistribute}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                >
                  <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Distribute evenly
                </button>
              )}
              <button
                type="button"
                disabled={bulkWorking}
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-1.5 text-[13px] font-medium text-[var(--status-danger)] hover:brightness-95 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                Delete selected
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-lg px-2.5 py-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Lead Queue List */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[12px] font-medium text-[var(--text-muted)]">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAll}
                aria-label="Select all visible leads"
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--brand-blue)]"
              />
              <span>Drag handle to re-order priority or drop onto an advisor card above</span>
            </div>
            <span className="tabular-nums">
              Showing {paginatedLeads.length} of {totalMatching} leads
            </span>
          </div>

          {loading ? (
            <div className="p-4">
              <table className="w-full">
                <TableRowsSkeleton rows={7} cols={5} />
              </table>
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="px-6 py-12 text-center text-[14px] text-[var(--text-muted)]">
              No leads match the current filters.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {paginatedLeads.map((l, idx) => {
                const isChecked = selectedIds.has(l.id);
                const isRowDropTarget = dragOverRowId === l.id && draggingLeadId !== l.id;
                const isToday = isSameLocalDay(l.createdAt, nowMs);
                const arrivalAge = formatArrivalAge(l.createdAt, nowMs);
                const assignedToAway =
                  l.assignedAdvisorId !== null &&
                  awayAdvisorIds.has(l.assignedAdvisorId);
                const autoAssignSecLeft =
                  !l.assignedAdvisorId && l.autoAssignAt && nowMs > 0
                    ? Math.max(
                        0,
                        Math.ceil((new Date(l.autoAssignAt).getTime() - nowMs) / 1000)
                      )
                    : null;

                return (
                  <div
                    key={l.id}
                    draggable
                    onDragStart={() => setDraggingLeadId(l.id)}
                    onDragEnd={() => {
                      setDraggingLeadId(null);
                      setDragOverAdvisorKey(null);
                      setDragOverRowId(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverRowId(l.id);
                    }}
                    onDragLeave={() => setDragOverRowId(null)}
                    onDrop={() => {
                      setDragOverRowId(null);
                      handleDropOnRow(l.id);
                      setDraggingLeadId(null);
                    }}
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      isRowDropTarget
                        ? "border-t-2 border-t-[var(--brand-blue)] bg-[var(--brand-blue-soft)]/50"
                        : isChecked
                        ? "bg-[var(--brand-blue-soft)]/40"
                        : "hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleRow(l.id)}
                        aria-label={`Select ${l.fullName}`}
                        className="h-4 w-4 shrink-0 rounded border-[var(--border-strong)] accent-[var(--brand-blue)]"
                      />
                      <span
                        title="Drag to re-arrange or drop onto an advisor card"
                        className="cursor-grab text-[var(--text-muted)] hover:text-[var(--text-primary)] active:cursor-grabbing"
                      >
                        <GripVertical className="h-4 w-4" strokeWidth={1.6} />
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => nudgeLead(l.id, "up")}
                          title="Move up"
                          aria-label={`Move ${l.fullName} up`}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-band)] hover:text-[var(--text-primary)] disabled:opacity-25"
                        >
                          <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === filteredLeads.length - 1}
                          onClick={() => nudgeLead(l.id, "down")}
                          title="Move down"
                          aria-label={`Move ${l.fullName} down`}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-band)] hover:text-[var(--text-primary)] disabled:opacity-25"
                        >
                          <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                            {l.fullName}
                          </span>
                          <span className="rounded-md bg-[var(--bg-band)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                            {SERVICES[l.service].shortLabel}
                          </span>
                          <span className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {l.stage}
                          </span>
                          {isToday && (
                            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Today
                            </span>
                          )}
                          {arrivalAge && (
                            <span
                              title={`Arrived ${formatExactTimestamp(l.createdAt)}`}
                              className="tabular-nums inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
                            >
                              <Clock className="h-3 w-3" strokeWidth={1.6} />
                              {arrivalAge}
                            </span>
                          )}
                          {assignedToAway && (
                            <span className="rounded-full border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              Advisor Away
                            </span>
                          )}
                          {autoAssignSecLeft !== null && (
                            <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--brand-blue-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-blue)]">
                              <Clock className="h-3 w-3" strokeWidth={1.75} />
                              {autoAssignSecLeft > 0
                                ? `Auto-assigns in ${autoAssignSecLeft}s`
                                : "Auto-assigning..."}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">
                          {l.phone} · {l.corridor} · {l.language} · {l.campaignName}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {!l.assignedAdvisorId && autoAssignSecLeft === null && (
                        <button
                          type="button"
                          disabled={autoAssigningId === l.id || bulkWorking}
                          onClick={() => handleAutoAssign([l.id])}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--brand-blue)] transition-colors hover:bg-[var(--brand-blue)] hover:text-white disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                          <span>{autoAssigningId === l.id ? "Assigning..." : "Auto assign"}</span>
                        </button>
                      )}
                      <SelectDropdown
                        value={l.assignedAdvisorId ? String(l.assignedAdvisorId) : ""}
                        ariaLabel={`Assign advisor for ${l.fullName}`}
                        size="sm"
                        align="right"
                        onChange={(val) =>
                          assignSingleLead(l.id, val ? Number(val) : null)
                        }
                        options={[
                          { value: "", label: "Unassigned" },
                          ...salesAdvisors.map((a) => ({
                            value: String(a.id),
                            label: a.onDuty === false ? `${a.name} (Away)` : a.name,
                            dotColor: a.avatarColor,
                          })),
                        ]}
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedLeadId(l.id)}
                        className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-band)] hover:text-[var(--text-primary)]"
                      >
                        Open case
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSingleLead(l)}
                        title={`Delete ${l.fullName}`}
                        aria-label={`Delete ${l.fullName}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>
                );
              })}
              {totalMatching > leads.length && (
                <div className="flex justify-center px-4 py-4">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                    className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                  >
                    {loadingMore
                      ? "Loading..."
                      : `Load 50 more (${totalMatching - leads.length} remaining)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {uploadModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Upload leads CSV"
          className="animate-fade-only fixed inset-0 z-[85] flex items-center justify-center bg-black/35 px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !importingCsv) {
              setUploadModalOpen(false);
            }
          }}
        >
          <div className="animate-modal-in w-full max-w-[440px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  Upload leads or advisor sheet
                </h2>
                <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                  Auto-detects dates, stages, remarks, and skips duplicate phone/email leads.
                </p>
              </div>
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => setUploadModalOpen(false)}
                aria-label="Close upload dialog"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                  Assign imported leads to
                </label>
                <SelectDropdown
                  value={uploadTargetAdvisorId}
                  onChange={setUploadTargetAdvisorId}
                  ariaLabel="Target advisor for CSV upload"
                  size="md"
                  fullWidth
                  options={[
                    { value: "", label: "Unassigned (Manual CSV tab)" },
                    ...salesAdvisors.map((a) => ({
                      value: String(a.id),
                      label: a.name,
                      dotColor: a.avatarColor,
                    })),
                  ]}
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                  Pick an advisor (e.g. Sakshi) to migrate their sheet directly into their Pipeline with all remarks & stages, or leave Unassigned for manual distribution.
                </p>
              </div>

              <label
                className={`mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--bg-obsidian)] px-4 py-2.5 text-[13px] font-medium text-white transition-opacity hover:opacity-90 ${
                  importingCsv ? "pointer-events-none opacity-60" : ""
                }`}
              >
                <Upload className="h-4 w-4" strokeWidth={1.6} />
                <span>{importingCsv ? "Importing leads..." : "Choose CSV file & import"}</span>
                <input
                  type="file"
                  accept=".csv,.tsv,text/csv,text/tab-separated-values"
                  onChange={handleLeadsCsvChange}
                  disabled={importingCsv}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin
        leadIds={filteredLeads.map((l) => l.id)}
        onNavigateLead={(id) => setSelectedLeadId(id)}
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
        onClose={() => setSelectedLeadId(null)}
        onUpdated={() => loadAll(true)}
      />
    </AppShell>
  );
}
