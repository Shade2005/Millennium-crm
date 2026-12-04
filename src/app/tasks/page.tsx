"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, AlertCircle, Calendar, ExternalLink, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { buildWhatsAppUrl, SERVICES } from "@/lib/domain";
import type { AdvisorDTO, LeadSummaryDTO } from "@/types/crm";

export default function TasksPage() {
  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);
  const [todayEndMs, setTodayEndMs] = useState<number>(0);

  const loadData = useCallback(async () => {
    const [lRes, aRes] = await Promise.all([
      fetch("/api/leads"),
      fetch("/api/advisors"),
    ]);
    const [lJson, aJson] = await Promise.all([lRes.json(), aRes.json()]);
    setLeads(lJson.leads ?? []);
    setAdvisors(aJson.advisors ?? []);
    const n = Date.now();
    const te = new Date();
    te.setHours(23, 59, 59, 999);
    setNowMs(n);
    setTodayEndMs(te.getTime());
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function markContacted(id: number) {
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markContacted: true }),
    });
    loadData();
  }

  const untouched = leads.filter((l) => !l.firstContactedAt && l.stage !== "Lost");
  const overdueFollowups = leads.filter(
    (l) =>
      nowMs > 0 &&
      l.firstContactedAt &&
      l.stage !== "Lost" &&
      l.nextFollowupAt &&
      new Date(l.nextFollowupAt).getTime() < nowMs
  );
  const dueToday = leads.filter(
    (l) =>
      nowMs > 0 &&
      l.firstContactedAt &&
      l.stage !== "Lost" &&
      l.nextFollowupAt &&
      new Date(l.nextFollowupAt).getTime() >= nowMs &&
      new Date(l.nextFollowupAt).getTime() <= todayEndMs
  );
  const expiringDocs = leads.filter((l) => l.docSummary.expiringSoon);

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
      overdueCount={untouched.length + overdueFollowups.length}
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

        <div className="space-y-6">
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
                    {sec.items.map((l) => (
                      <div
                        key={l.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[14px] font-medium text-[var(--text-primary)]">
                              {l.fullName}
                            </span>
                            {l.slaBreached && (
                              <span className="tabular-nums text-[12px] font-medium text-[var(--status-danger)]">
                                {l.ageMinutes}m waiting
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
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
                          >
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                            WhatsApp
                          </a>

                          {sec.showMarkContacted && (
                            <button
                              type="button"
                              onClick={() => markContacted(l.id)}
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
                            onClick={() => setSelectedLeadId(l.id)}
                            className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            Open case
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        advisors={advisors}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={loadData}
      />
    </AppShell>
  );
}
