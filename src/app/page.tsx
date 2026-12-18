"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Clock, AlertCircle, Calendar } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RevenueSpendChart } from "@/components/TelemetryCharts";
import { AddLeadModal } from "@/components/AddLeadModal";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import {
  KpiStripSkeleton,
  LeaderboardSkeleton,
  PriorityQueueSkeleton,
  RevenueChartSkeleton,
  TableRowsSkeleton,
} from "@/components/Skeletons";
import {
  formatAed,
  isClosedStage,
  SERVICE_LIST,
  SERVICES,
  type ServiceKey,
} from "@/lib/domain";
import { useLiveClock } from "@/lib/useLiveSla";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

interface DashboardData {
  kpis: {
    activeLeadsCount: number;
    totalLeadsCount: number;
    retainersCollectedAed: number;
    totalPipelineValueAed: number;
    paidLeadsCount: number;
    slaCompliancePct: number;
    conversionPct: number;
    untouchedBreached: number;
  };
  serviceBreakdown: {
    key: ServiceKey;
    label: string;
    shortLabel: string;
    leadCount: number;
    paidCount: number;
    revenueAed: number;
    pendingAed?: number;
    spendAed: number;
  }[];
  priorityQueue: {
    id: number;
    fullName: string;
    phone: string;
    service: ServiceKey;
    stage: string;
    corridor: string;
    advisorName: string;
    priorityType: "SLA" | "OVERDUE" | "TODAY" | "EXPIRY";
    priorityReason: string;
  }[];
  leaderboard: {
    id: number;
    name: string;
    title: string;
    avatarColor: string;
    leadCount: number;
    closedAed: number;
    avgResponseMins: number;
  }[];
}

export default function OverviewPage() {
  const nowMs = useLiveClock(15000);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableService, setTableService] = useState<ServiceKey | "ALL">("ALL");
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [hiddenLeadIds, setHiddenLeadIds] = useState<Set<number>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const isAdmin = currentUser?.role === "admin";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search).get("lead");
    if (p && Number(p)) setSelectedLeadId(Number(p));
  }, []);

  const selectLead = useCallback((id: number | null) => {
    setSelectedLeadId(id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (id !== null) url.searchParams.set("lead", String(id));
      else url.searchParams.delete("lead");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [dRes, lRes, aRes] = await Promise.all([
        fetch("/api/dashboard"),
        fetch("/api/leads?limit=60"),
        fetch("/api/advisors"),
      ]);
      const [dJson, lJson, aJson] = await Promise.all([
        dRes.json(),
        lRes.json(),
        aRes.json(),
      ]);
      setDashboard(dJson);
      setLeads(lJson.leads ?? []);
      setAdvisors(aJson.advisors ?? []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onSync = () => loadAll(true);
    window.addEventListener("crm:leads-changed", onSync);
    return () => window.removeEventListener("crm:leads-changed", onSync);
  }, [loadAll]);

  const visibleLeads = useMemo(
    () => leads.filter((l) => !hiddenLeadIds.has(l.id)),
    [leads, hiddenLeadIds]
  );

  const serviceCounts = visibleLeads.reduce<Partial<Record<ServiceKey, number>>>(
    (acc, l) => {
      acc[l.service] = (acc[l.service] || 0) + 1;
      return acc;
    },
    {}
  );

  const untouchedCount = visibleLeads.filter(
    (l) => !l.firstContactedAt && !isClosedStage(l.stage)
  ).length;
  const handoverCount = visibleLeads.filter((l) => l.handoverPending).length;
  const overdueCount = visibleLeads.filter(
    (l) =>
      nowMs > 0 &&
      l.firstContactedAt &&
      !isClosedStage(l.stage) &&
      l.nextFollowupAt &&
      new Date(l.nextFollowupAt).getTime() < nowMs
  ).length;

  const filteredTableLeads = useMemo(
    () =>
      visibleLeads
        .filter((l) => tableService === "ALL" || l.service === tableService)
        .slice(0, 8),
    [visibleLeads, tableService]
  );

  const drawerLeadIds = useMemo(
    () => filteredTableLeads.map((l) => l.id),
    [filteredTableLeads]
  );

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
      <div className="mx-auto max-w-[1440px] px-6 py-6">
        {/* Page Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Overview
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Millennium Advisory · Nov–Dec 2026
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[14px] font-medium text-white transition-[opacity] duration-150 hover:opacity-90"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add lead
          </button>
        </div>

        {/* 3 Clean KPI Blocks or Skeleton */}
        {loading ? (
          <KpiStripSkeleton count={3} />
        ) : (
          <div className="animate-fade-in mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-5">
              <div className="text-[13px] text-[var(--text-secondary)]">Active leads</div>
              <div className="tabular-nums mt-1 text-[30px] font-semibold tracking-[-0.02em]">
                {dashboard?.kpis.activeLeadsCount ?? 0}
              </div>
              <div className="mt-1 text-[13px] text-[var(--text-muted)] tabular-nums">
                {dashboard?.kpis.paidLeadsCount ?? 0} retainers settled across 4 services
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-5">
              <div className="text-[13px] text-[var(--text-secondary)]">
                Retainers collected
              </div>
              <div className="tabular-nums mt-1 text-[30px] font-semibold tracking-[-0.02em]">
                {formatAed(dashboard?.kpis.retainersCollectedAed ?? 0)}
              </div>
              <div className="mt-1 text-[13px] text-[var(--text-muted)] tabular-nums">
                {formatAed(dashboard?.kpis.totalPipelineValueAed ?? 0)} pending / to be paid later
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-5">
              <div className="text-[13px] text-[var(--text-secondary)]">
                15-minute SLA met
              </div>
              <div className="tabular-nums mt-1 text-[30px] font-semibold tracking-[-0.02em]">
                {dashboard?.kpis.slaCompliancePct ?? 100}%
              </div>
              <div className="mt-1 text-[13px] text-[var(--text-muted)] tabular-nums">
                {dashboard?.kpis.untouchedBreached ?? 0} untouched leads over 15m
              </div>
            </div>
          </div>
        )}

        {/* 3-Column Bento Grid: Advisor Performance (left) | Revenue vs Spend (center, dominant) | Priority + Active Cases (right) */}
        <div
          className={`grid grid-cols-1 gap-6 ${
            isAdmin
              ? "xl:grid-cols-[minmax(220px,2.8fr)_minmax(0,5.6fr)_minmax(270px,3.6fr)]"
              : "xl:grid-cols-[minmax(0,8fr)_minmax(300px,4fr)]"
          }`}
        >
          {/* Left (Admin only): Advisor Performance */}
          {isAdmin && (
            <div className="min-w-0">
              <section className="h-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
                <h2 className="mb-4 text-[16px] font-semibold">Advisor performance</h2>
                {loading ? (
                  <LeaderboardSkeleton rows={4} />
                ) : (
                  <div className="animate-fade-only space-y-3">
                    {(dashboard?.leaderboard ?? []).map((adv) => (
                      <div
                        key={adv.id}
                        className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3 last:border-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                            {adv.name}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] tabular-nums">
                            {adv.leadCount} cases · {adv.avgResponseMins}m avg first response
                          </div>
                        </div>
                        <div className="tabular-nums shrink-0 text-[14px] font-semibold text-[var(--text-primary)]">
                          {formatAed(adv.closedAed)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Center (dominant): Retainer Revenue vs Meta Ad Spend */}
          <div className="min-w-0">
            <section className="h-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[16px] font-semibold">
                  {isAdmin
                    ? "Retainer revenue vs Meta ad spend"
                    : "Your collected vs pending by service"}
                </h2>
                {isAdmin && (
                  <Link
                    href="/campaigns"
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Campaign ROI
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </Link>
                )}
              </div>
              {loading ? (
                <RevenueChartSkeleton />
              ) : (
                <div className="animate-fade-only">
                  <RevenueSpendChart
                    data={dashboard?.serviceBreakdown ?? []}
                    showSpend={isAdmin}
                  />
                </div>
              )}
            </section>
          </div>

          {/* Right: Priority Follow-ups (top) + Active Cases (bottom) */}
          <div className="min-w-0 space-y-6">
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[16px] font-semibold">Priority attention</h2>
                <Link
                  href="/pipeline"
                  className="text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  See all
                </Link>
              </div>

              {loading ? (
                <PriorityQueueSkeleton rows={4} />
              ) : (
              <div className="animate-fade-only space-y-2.5">
                {(dashboard?.priorityQueue ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectLead(item.id)}
                    className="flex w-full items-start justify-between gap-3 rounded-xl border border-[var(--border-hairline)] p-3 text-left transition-[background-color,border-color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {item.priorityType === "SLA" ? (
                          <Clock
                            className="h-4 w-4 shrink-0 text-[var(--accent)]"
                            strokeWidth={1.5}
                          />
                        ) : item.priorityType === "EXPIRY" ? (
                          <AlertCircle
                            className="h-4 w-4 shrink-0 text-[var(--status-danger)]"
                            strokeWidth={1.5}
                          />
                        ) : (
                          <Calendar
                            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                            strokeWidth={1.5}
                          />
                        )}
                        <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                          {item.fullName}
                        </span>
                      </div>
                      <div className="mt-1 pl-6 text-[13px] text-[var(--text-secondary)]">
                        {item.priorityReason}
                      </div>
                      <div className="mt-0.5 pl-6 text-[12px] text-[var(--text-muted)]">
                        {item.corridor} · {item.advisorName}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              )}
            </section>

            {/* Active Cases Responsive Table */}
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="overview-cases-title" className="text-[16px] font-semibold">
                  Active cases
                </h2>
                <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => setTableService("ALL")}
                    className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                      tableService === "ALL"
                        ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    All
                  </button>
                  {SERVICE_LIST.map((srv) => (
                    <button
                      key={srv.key}
                      type="button"
                      onClick={() => setTableService(srv.key)}
                      className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                        tableService === srv.key
                          ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {srv.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="overview-cases-title"
                className="table-wrapper"
              >
                <table>
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] text-[13px] text-[var(--text-muted)]">
                      <th className="py-2.5 pr-4 font-medium">Client</th>
                      <th className="py-2.5 px-3 font-medium">Service</th>
                      <th className="py-2.5 px-3 font-medium">Corridor</th>
                      <th className="py-2.5 px-3 font-medium">Stage</th>
                      <th className="py-2.5 px-3 font-medium">Advisor</th>
                      <th className="py-2.5 pl-3 text-right font-medium">Collected</th>
                    </tr>
                  </thead>
                  {loading ? (
                    <TableRowsSkeleton rows={6} cols={6} />
                  ) : (
                    <tbody
                      key={tableService}
                      className="animate-fade-in divide-y divide-[var(--border-hairline)] text-[13px]"
                    >
                      {filteredTableLeads.map((l) => (
                        <tr
                          key={l.id}
                          onClick={() => selectLead(l.id)}
                          className="cursor-pointer transition-[background-color] duration-150"
                        >
                          <th className="py-3 pr-4">
                            <div className="font-medium text-[var(--text-primary)]">
                              {l.fullName}
                            </div>
                            <div className="text-[12px] font-normal text-[var(--text-muted)]">
                              {l.campaignName}
                            </div>
                          </th>
                          <td
                            data-label="Service"
                            className="py-3 px-3 text-[var(--text-secondary)]"
                          >
                            {SERVICES[l.service].shortLabel}
                          </td>
                          <td
                            data-label="Corridor"
                            className="py-3 px-3 text-[var(--text-secondary)]"
                          >
                            {l.corridor}
                          </td>
                          <td data-label="Stage" className="py-3 px-3">
                            <span className="font-medium text-[var(--text-primary)]">
                              {l.stage}
                            </span>
                          </td>
                          <td
                            data-label="Advisor"
                            className="py-3 px-3 text-[var(--text-secondary)]"
                          >
                            {l.advisor?.name || "Unassigned"}
                          </td>
                          <td
                            data-label="Collected"
                            className="tabular-nums py-3 pl-3 text-right font-medium text-[var(--text-primary)]"
                          >
                            {formatAed(l.retainerPaidAed)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  )}
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>

      <AddLeadModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => loadAll(true)}
        onOpenExistingLead={(id) => selectLead(id)}
        existingLeads={visibleLeads}
      />
      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        leadIds={drawerLeadIds}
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
        onUpdated={() => loadAll(true)}
      />
    </AppShell>
  );
}
