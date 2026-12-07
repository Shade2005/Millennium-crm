"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, AlertCircle, Calendar, ExternalLink, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { TasksQueueSkeleton } from "@/components/Skeletons";
import { useToast } from "@/components/ToastProvider";
import {
  formatDurationCompact,
  getLiveSlaState,
  useLiveClock,
} from "@/lib/useLiveSla";
import { buildWhatsAppUrl, isClosedStage, SERVICES } from "@/lib/domain";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

export default function TasksPage() {
  const { toast } = useToast();
  const nowMs = useLiveClock(1000);

  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [hiddenLeadIds, setHiddenLeadIds] = useState<Set<number>>(new Set());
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

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [lRes, aRes] = await Promise.all([
        fetch("/api/leads"),
        fetch("/api/advisors"),
      ]);
      const [lJson, aJson] = await Promise.all([lRes.json(), aRes.json()]);
      setLeads(lJson.leads ?? []);
      setAdvisors(aJson.advisors ?? []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onSync = () => loadData(true);
    window.addEventListener("crm:leads-changed", onSync);
    return () => window.removeEventListener("crm:leads-changed", onSync);
  }, [loadData]);

  async function markContacted(lead: LeadSummaryDTO) {
    const prevLeads = leads;
    const nowIso = new Date().toISOString();

    // Optimistic update
    setLeads((cur) =>
      cur.map((l) =>
        l.id === lead.id
          ? {
              ...l,
              firstContactedAt: nowIso,
              stage: l.stage === "New Lead" ? "Contacted" : l.stage,
            }
          : l
      )
    );

    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markContacted: true }),
      });
      if (!res.ok) {
        setLeads(prevLeads);
        toast({ message: "Could not mark contacted — reverted", tone: "danger" });
        return;
      }

      toast({
        message: `${lead.fullName} marked contacted`,
        tone: "success",
        onUndo: async () => {
          setLeads(prevLeads);
          await fetch(`/api/leads/${lead.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              firstContactedAt: null,
              stage: lead.stage,
            }),
          });
          loadData(true);
        },
      });

      loadData(true);
    } catch {
      setLeads(prevLeads);
      toast({ message: "Network error — reverted", tone: "danger" });
    }
  }

  const visibleLeads = useMemo(
    () => leads.filter((l) => !hiddenLeadIds.has(l.id)),
    [leads, hiddenLeadIds]
  );

  const todayEndMs = useMemo(() => {
    if (nowMs === 0) return 0;
    const te = new Date(nowMs);
    te.setHours(23, 59, 59, 999);
    return te.getTime();
  }, [nowMs]);

  const untouched = useMemo(
    () => visibleLeads.filter((l) => !l.firstContactedAt && !isClosedStage(l.stage)),
    [visibleLeads]
  );
  const overdueFollowups = useMemo(
    () =>
      visibleLeads.filter(
        (l) =>
          nowMs > 0 &&
          l.firstContactedAt &&
          !isClosedStage(l.stage) &&
          l.nextFollowupAt &&
          new Date(l.nextFollowupAt).getTime() < nowMs
      ),
    [visibleLeads, nowMs]
  );
  const dueToday = useMemo(
    () =>
      visibleLeads.filter(
        (l) =>
          nowMs > 0 &&
          l.firstContactedAt &&
          !isClosedStage(l.stage) &&
          l.nextFollowupAt &&
          new Date(l.nextFollowupAt).getTime() >= nowMs &&
          new Date(l.nextFollowupAt).getTime() <= todayEndMs
      ),
    [visibleLeads, nowMs, todayEndMs]
  );
  const expiringDocs = useMemo(
    () => visibleLeads.filter((l) => l.docSummary.expiringSoon),
    [visibleLeads]
  );

  const queueLeadIds = useMemo(() => {
    const seen = new Set<number>();
    const ids: number[] = [];
    for (const l of [...untouched, ...overdueFollowups, ...dueToday, ...expiringDocs]) {
      if (!seen.has(l.id)) {
        seen.add(l.id);
        ids.push(l.id);
      }
    }
    return ids;
  }, [untouched, overdueFollowups, dueToday, expiringDocs]);

  const sections = [
    {
      title: "Untouched leads (15-minute SLA)",
      subtitle: "New inquiries awaiting first advisor outreach",
      icon: Clock,
      items: untouched,
      showMarkContacted: true,
    },
    {
      title: "Overdue follow-ups",
      subtitle: "Scheduled follow-up time has passed",
      icon: AlertCircle,
      items: overdueFollowups,
      showMarkContacted: false,
    },
    {
      title: "Due today",
      subtitle: "Calls and document check-ins scheduled for today",
      icon: Calendar,
      items: dueToday,
      showMarkContacted: false,
    },
    {
      title: "Expiring documents (under 90 days)",
      subtitle: "Passports or certificates nearing expiry",
      icon: AlertCircle,
      items: expiringDocs,
      showMarkContacted: false,
    },
  ];

  return (
    <AppShell
      untouchedCount={untouched.length}
      overdueCount={overdueFollowups.length}
      onUserLoaded={setCurrentUser}
      onSelectLead={(id) => selectLead(id)}
    >
      <div className="mx-auto max-w-[1200px] px-6 py-6">
        <div className="mb-6">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
            Follow-ups & SLA queue
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Prioritized outreach queue across Study Abroad, Work Abroad, Immigration, and Visit Visas
          </p>
        </div>

        {loading ? (
          <TasksQueueSkeleton />
        ) : (
          <div className="animate-fade-in space-y-6">
            {sections.map((sec) => {
              const Icon = sec.icon;
              return (
                <section
                  key={sec.title}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
                      <div>
                        <h2 className="text-[16px] font-semibold">{sec.title}</h2>
                        <p className="text-[13px] text-[var(--text-muted)]">
                          {sec.subtitle}
                        </p>
                      </div>
                    </div>
                    <span className="tabular-nums rounded-md bg-[var(--bg-band)] px-2.5 py-1 text-[13px] font-medium">
                      {sec.items.length}
                    </span>
                  </div>

                  {sec.items.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-subtle)] px-4 py-3 text-[13px] text-[var(--text-muted)]">
                      Queue is clear.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {sec.items.map((l) => {
                        const liveSla = getLiveSlaState(
                          l.createdAt,
                          l.firstContactedAt,
                          nowMs,
                          l.stage
                        );
                        const lastTouchIso =
                          l.latestActivityAt || l.firstContactedAt || l.createdAt;
                        const sinceContactMs =
                          nowMs > 0
                            ? Math.max(0, nowMs - new Date(lastTouchIso).getTime())
                            : 0;
                        const followupDiffMs =
                          nowMs > 0 && l.nextFollowupAt
                            ? nowMs - new Date(l.nextFollowupAt).getTime()
                            : null;
                        const isOverdueFollowup =
                          !liveSla.active &&
                          followupDiffMs !== null &&
                          followupDiffMs > 0;
                        const isDueSoon =
                          !liveSla.active &&
                          followupDiffMs !== null &&
                          followupDiffMs <= 0;

                        return (
                          <div
                            key={l.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[14px] font-medium text-[var(--text-primary)]">
                                  {l.fullName}
                                </span>
                                {liveSla.active && (
                                  <span
                                    className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                      liveSla.breached
                                        ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                        : liveSla.warning
                                        ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                                        : "bg-[var(--bg-band)] text-[var(--text-secondary)]"
                                    }`}
                                  >
                                    <Clock className="h-3 w-3" strokeWidth={1.75} />
                                    {liveSla.label}
                                  </span>
                                )}
                                {isOverdueFollowup && (
                                  <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
                                    <Clock className="h-3 w-3" strokeWidth={1.75} />
                                    Overdue {formatDurationCompact(followupDiffMs)}
                                  </span>
                                )}
                                {isDueSoon && (
                                  <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--brand-blue-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-blue)]">
                                    <Clock className="h-3 w-3" strokeWidth={1.75} />
                                    Due in {formatDurationCompact(-followupDiffMs)}
                                  </span>
                                )}
                                {!liveSla.active && nowMs > 0 && (
                                  <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--bg-band)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                    No contact {formatDurationCompact(sinceContactMs)}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                                {SERVICES[l.service].label} · {l.corridor} · {l.language} ·{" "}
                                {l.advisor?.name || "Unassigned"}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={buildWhatsAppUrl(
                                  l.whatsapp || l.phone,
                                  `Hi ${l.fullName.split(" ")[0]}, following up from Millennium Advisory regarding your ${l.corridor} inquiry.`
                                )}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => {
                                  if (!l.firstContactedAt) markContacted(l);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
                              >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                                WhatsApp
                              </a>

                              {sec.showMarkContacted && (
                                <button
                                  type="button"
                                  onClick={() => markContacted(l)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] font-medium hover:bg-[var(--bg-subtle)]"
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 text-[var(--status-ok)]"
                                    strokeWidth={1.5}
                                  />
                                  Mark contacted
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => selectLead(l.id)}
                                className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                              >
                                Open case
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        isAdmin={isAdmin}
        leadIds={queueLeadIds}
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
