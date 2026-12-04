"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RadialTickGauge, WeeklyLeadsChart } from "@/components/TelemetryCharts";
import { AddLeadModal } from "@/components/AddLeadModal";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import {
  formatAed,
  mapStageToUnified,
  SERVICE_LIST,
  SERVICES,
  UNIFIED_STAGES,
  type ServiceKey,
} from "@/lib/domain";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

function PipelineContent() {
  const searchParams = useSearchParams();
  const initialService =
    (searchParams.get("service") as ServiceKey | "ALL" | null) || "ALL";
  const initialAdvisor = searchParams.get("advisorId") || "ALL";

  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [weeklyLeads, setWeeklyLeads] = useState<
    { day: string; prior: number; current: number }[]
  >([]);
  const [slaCompliancePct, setSlaCompliancePct] = useState(100);
  const [retainersCollectedAed, setRetainersCollectedAed] = useState(0);

  const [service, setService] = useState<ServiceKey | "ALL">(initialService);
  const [advisorId, setAdvisorId] = useState<string>(initialAdvisor);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [dragLeadId, setDragLeadId] = useState<number | null>(null);
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const isAdmin = currentUser?.role === "admin";

  useEffect(() => {
    const srv = searchParams.get("service") as ServiceKey | null;
    if (srv && SERVICES[srv]) setService(srv);
    const adv = searchParams.get("advisorId");
    if (adv) setAdvisorId(adv);
  }, [searchParams]);

  const loadData = useCallback(async () => {
    const [lRes, aRes, dRes] = await Promise.all([
      fetch("/api/leads"),
      fetch("/api/advisors"),
      fetch("/api/dashboard"),
    ]);
    const [lJson, aJson, dJson] = await Promise.all([
      lRes.json(),
      aRes.json(),
      dRes.json(),
    ]);
    setLeads(lJson.leads ?? []);
    setAdvisors(aJson.advisors ?? []);
    setWeeklyLeads(dJson.weeklyLeads ?? []);
    setSlaCompliancePct(dJson.kpis?.slaCompliancePct ?? 100);
    setRetainersCollectedAed(dJson.kpis?.retainersCollectedAed ?? 0);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const serviceCounts = leads.reduce<Partial<Record<ServiceKey, number>>>(
    (acc, l) => {
      acc[l.service] = (acc[l.service] || 0) + 1;
      return acc;
    },
    {}
  );

  const filteredLeads = leads.filter((l) => {
    if (service !== "ALL" && l.service !== service) return false;
    if (advisorId !== "ALL" && String(l.assignedAdvisorId) !== advisorId) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${l.fullName} ${l.phone} ${l.corridor} ${l.campaignName} ${l.language}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const columns: string[] =
    service === "ALL" ? [...UNIFIED_STAGES] : SERVICES[service].stages;

  async function moveLeadToStage(lead: LeadSummaryDTO, targetColumn: string) {
    // When in ALL view, map unified column name to a concrete stage on that lead's service
    let concreteStage = targetColumn;
    if (service === "ALL") {
      const stages = SERVICES[lead.service].stages;
      if (targetColumn === "New Lead") concreteStage = "New Lead";
      else if (targetColumn === "Contacted") concreteStage = "Contacted";
      else if (targetColumn === "Qualified / Assessment") concreteStage = stages[2] || "Contacted";
      else if (targetColumn === "Retainer Paid") concreteStage = "Retainer Paid";
      else if (targetColumn === "Processing / Filed") concreteStage = stages[5] || "Retainer Paid";
      else concreteStage = stages[stages.length - 2] || "Approved";
    }

    if (concreteStage === lead.stage) return;

    await fetch(`/api/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: concreteStage }),
    });
    loadData();
  }

  const untouchedCount = leads.filter((l) => !l.firstContactedAt).length;

  return (
    <AppShell
      serviceCounts={serviceCounts}
      untouchedCount={untouchedCount}
      onUserLoaded={setCurrentUser}
    >
      <div className="flex flex-col">
        {/* Top Utility Bar (matches Reference 1) */}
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
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search leads"
                aria-label="Search leads"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-1.5 pl-9 pr-3 text-[14px] outline-none focus:border-[var(--bg-obsidian)] focus:bg-[var(--bg-canvas)]"
              />
            </div>

            {/* Service Segmented Switcher */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setService("ALL")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium ${
                  service === "ALL"
                    ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                All
              </button>
              {SERVICE_LIST.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setService(s.key)}
                  className={`rounded-md px-2.5 py-1 text-[13px] font-medium ${
                    service === s.key
                      ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <select
                value={advisorId}
                onChange={(e) => setAdvisorId(e.target.value)}
                aria-label="Filter by advisor"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] text-[var(--text-secondary)]"
              >
                <option value="ALL">All advisors</option>
                {advisors.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex rounded-lg bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium ${
                  viewMode === "kanban"
                    ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium ${
                  viewMode === "table"
                    ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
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

        {/* Warm-Alabaster Telemetry Band (Reference 1 signature strip) */}
        <section
          aria-label="Pipeline telemetry"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-band)] px-6 py-5"
        >
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
            <div className="md:col-span-4">
              <WeeklyLeadsChart data={weeklyLeads} />
            </div>

            <div className="flex justify-center md:col-span-4">
              <RadialTickGauge
                percentage={slaCompliancePct}
                label="15-min SLA compliance"
              />
            </div>

            <div className="grid grid-cols-2 gap-4 md:col-span-4">
              <div>
                <div className="tabular-nums whitespace-nowrap text-[26px] font-semibold tracking-[-0.02em]">
                  {filteredLeads.length}
                </div>
                <Link
                  href="/tasks"
                  className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <span>Active cases in view</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              </div>

              <div>
                <div className="tabular-nums whitespace-nowrap text-[26px] font-semibold tracking-[-0.02em]">
                  {formatAed(retainersCollectedAed)}
                </div>
                <Link
                  href="/campaigns"
                  className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <span>Retainers collected</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Kanban Board or Table View */}
        {viewMode === "kanban" ? (
          <div className="overflow-x-auto px-6 py-6">
            <div className="flex min-w-max gap-4">
              {columns.map((col) => {
                const colLeads = filteredLeads.filter((l) =>
                  service === "ALL"
                    ? mapStageToUnified(l.stage) === col
                    : l.stage === col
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
                    className="flex w-[276px] shrink-0 flex-col gap-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                        {col}
                      </h2>
                      <span className="tabular-nums inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[13px] text-[var(--text-secondary)]">
                        {colLeads.length}
                        <ArrowUpDown className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.5} />
                      </span>
                    </div>

                    <div className="flex min-h-[260px] flex-col gap-3 rounded-xl bg-[var(--bg-subtle)] p-2">
                      {colLeads.map((card) => {
                        const isSelected = selectedLeadId === card.id;
                        return (
                          <article
                            key={card.id}
                            draggable
                            onDragStart={() => setDragLeadId(card.id)}
                            onClick={() => setSelectedLeadId(card.id)}
                            className={`cursor-pointer rounded-xl border p-4 transition-[background-color,border-color,color] duration-150 ${
                              isSelected
                                ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-[15px] font-medium leading-snug">
                                {card.fullName}
                              </h3>
                              {(card.slaBreached || card.slaPending) && (
                                <span
                                  title={
                                    card.slaBreached
                                      ? "15m SLA breached"
                                      : "New untouched lead"
                                  }
                                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                    card.slaBreached
                                      ? "bg-[var(--status-danger)]"
                                      : "bg-[var(--accent)]"
                                  }`}
                                />
                              )}
                            </div>

                            <p
                              className={`mt-1 line-clamp-2 text-[13px] ${
                                isSelected
                                  ? "text-white/75"
                                  : "text-[var(--text-secondary)]"
                              }`}
                            >
                              {SERVICES[card.service].shortLabel} · {card.corridor} ·{" "}
                              {card.language}
                            </p>

                            {isSelected && (
                              <div className="mt-3 space-y-1 border-t border-white/15 pt-2.5 text-[12px] text-white/80">
                                <div>{card.campaignName}</div>
                                <div>
                                  Advisor: {card.advisor?.name || "Unassigned"}
                                </div>
                              </div>
                            )}

                            <div
                              className={`mt-3 flex items-center justify-between text-[12px] tabular-nums ${
                                isSelected
                                  ? "text-white/75"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1 rounded border border-current/20 px-1.5 py-0.5">
                                <Calendar className="h-3 w-3" strokeWidth={1.5} />
                                {card.nextFollowupAt
                                  ? new Date(card.nextFollowupAt).toLocaleDateString(
                                      "en-GB",
                                      { day: "2-digit", month: "short" }
                                    )
                                  : "No date"}
                              </span>

                              <span className="flex items-center gap-2.5">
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
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-6 py-6">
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
                    <th className="py-2.5 px-3 font-medium">Service</th>
                    <th className="py-2.5 px-3 font-medium">Stage</th>
                    <th className="py-2.5 px-3 font-medium">Corridor</th>
                    <th className="py-2.5 px-3 font-medium">Advisor</th>
                    <th className="py-2.5 px-3 font-medium">Docs</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {filteredLeads.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => setSelectedLeadId(l.id)}
                      className="cursor-pointer"
                    >
                      <th className="py-3 pr-4">
                        <div className="font-medium">{l.fullName}</div>
                        <div className="text-[12px] font-normal text-[var(--text-muted)]">
                          {l.phone}
                        </div>
                      </th>
                      <td data-label="Service" className="py-3 px-3">
                        {SERVICES[l.service].label}
                      </td>
                      <td data-label="Stage" className="py-3 px-3 font-medium">
                        {l.stage}
                      </td>
                      <td data-label="Corridor" className="py-3 px-3">
                        {l.corridor}
                      </td>
                      <td data-label="Advisor" className="py-3 px-3">
                        {l.advisor?.name || "Unassigned"}
                      </td>
                      <td data-label="Docs" className="py-3 px-3 tabular-nums">
                        {l.docSummary.verified}/{l.docSummary.total}
                      </td>
                      <td
                        data-label="Value"
                        className="tabular-nums py-3 pl-3 text-right font-medium"
                      >
                        {formatAed(l.retainerPaidAed || l.dealValueAed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <AddLeadModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={loadData}
        defaultService={service === "ALL" ? "STUDY" : service}
      />
      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={loadData}
      />
    </AppShell>
  );
}

export default function PipelinePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-[14px] text-[var(--text-muted)]">
          Loading pipeline...
        </div>
      }
    >
      <PipelineContent />
    </Suspense>
  );
}
