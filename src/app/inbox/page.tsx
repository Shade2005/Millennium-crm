"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, ExternalLink, Send, Clock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { InboxThreadSkeleton, SkeletonBlock } from "@/components/Skeletons";
import { SelectDropdown } from "@/components/SelectDropdown";
import { useToast } from "@/components/ToastProvider";
import { getLiveSlaState, useLiveClock } from "@/lib/useLiveSla";
import {
  buildWhatsAppUrl,
  fillTemplate,
  QUICK_REPLY_TEMPLATES,
  SERVICES,
  SOURCE_LABELS,
  type LeadSource,
} from "@/lib/domain";
import type { ActivityDTO, LeadSummaryDTO } from "@/types/crm";

export default function InboxPage() {
  const { toast } = useToast();
  const nowMs = useLiveClock(15000);

  const [leads, setLeads] = useState<LeadSummaryDTO[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activities, setActivities] = useState<ActivityDTO[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [channelFilter, setChannelFilter] = useState<LeadSource | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const loadLeads = useCallback(async (silent = false) => {
    if (!silent) setLoadingLeads(true);
    try {
      const res = await fetch("/api/leads");
      const data = await res.json();
      const list: LeadSummaryDTO[] = data.leads ?? [];
      setLeads(list);
      setSelectedId((prev) => prev ?? list[0]?.id ?? null);
    } finally {
      if (!silent) setLoadingLeads(false);
    }
  }, []);

  const loadThread = useCallback(async (id: number, silent = false) => {
    if (!silent) setLoadingThread(true);
    try {
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setActivities(data.activities ?? []);
    } finally {
      if (!silent) setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    if (selectedId !== null) {
      loadThread(selectedId);
    }
  }, [selectedId, loadThread]);

  const filteredLeads = leads.filter((l) => {
    if (channelFilter !== "ALL" && l.source !== channelFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (
        !`${l.fullName} ${l.corridor} ${l.latestMessage}`.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const activeLead = leads.find((l) => l.id === selectedId) ?? null;

  async function handleSend(openWa: boolean) {
    if (!activeLead || !draft.trim()) return;
    const messageBody = draft.trim();
    const actType = activeLead.source === "IG_DM" ? "IG_DM" : "WHATSAPP";

    if (openWa) {
      window.open(
        buildWhatsAppUrl(activeLead.whatsapp || activeLead.phone, messageBody),
        "_blank",
        "noopener,noreferrer"
      );
    }

    const prevActivities = activities;
    const optimistic: ActivityDTO = {
      id: -Date.now(),
      leadId: activeLead.id,
      advisorId: null,
      advisorName: "You",
      type: actType,
      direction: "OUTBOUND",
      body: messageBody,
      createdAt: new Date().toISOString(),
    };

    // Optimistic append
    setActivities((cur) => [optimistic, ...cur]);
    setDraft("");
    setSending(true);

    try {
      const res = await fetch(`/api/leads/${activeLead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: actType,
          direction: "OUTBOUND",
          body: messageBody,
        }),
      });
      if (!res.ok) {
        setActivities(prevActivities);
        setDraft(messageBody);
        toast({ message: "Failed to log reply — restored draft", tone: "danger" });
        return;
      }
      toast({
        message: openWa ? "Opened WhatsApp & logged reply" : "Reply logged",
        tone: "success",
      });
      await Promise.all([loadThread(activeLead.id, true), loadLeads(true)]);
    } catch {
      setActivities(prevActivities);
      setDraft(messageBody);
      toast({ message: "Network error logging reply", tone: "danger" });
    } finally {
      setSending(false);
    }
  }

  const untouchedCount = leads.filter(
    (l) => !l.firstContactedAt && l.stage !== "Lost"
  ).length;

  const activeSla = activeLead
    ? getLiveSlaState(
        activeLead.createdAt,
        activeLead.firstContactedAt,
        nowMs,
        activeLead.stage
      )
    : null;

  return (
    <AppShell
      untouchedCount={untouchedCount}
      onSelectLead={(id) => setSelectedId(id)}
    >
      <div className="flex h-[calc(100dvh-57px)] flex-col lg:h-dvh lg:flex-row">
        {/* Left 65%: Active Thread + Template Strip */}
        <div className="flex min-w-0 flex-1 flex-col border-b border-[var(--border-hairline)] lg:border-b-0 lg:border-r">
          {activeLead ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[18px] font-semibold text-[var(--text-primary)]">
                      {activeLead.fullName}
                    </h1>
                    {activeSla?.active && (
                      <span
                        className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          activeSla.breached
                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : activeSla.warning
                            ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                            : "bg-[var(--bg-band)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        {activeSla.label}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                    {SERVICES[activeLead.service].label} · {activeLead.corridor} ·{" "}
                    {SOURCE_LABELS[activeLead.source]} ·{" "}
                    {activeLead.advisor?.name || "Unassigned"}
                  </div>
                </div>

                <a
                  href={buildWhatsAppUrl(
                    activeLead.whatsapp || activeLead.phone,
                    draft || undefined
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white hover:opacity-90"
                >
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Open in WhatsApp
                </a>
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-subtle)] px-6 py-5">
                {loadingThread ? (
                  <div className="space-y-3">
                    <SkeletonBlock className="h-16 w-2/3 rounded-xl" />
                    <SkeletonBlock className="ml-auto h-16 w-1/2 rounded-xl" />
                    <SkeletonBlock className="h-14 w-3/5 rounded-xl" />
                  </div>
                ) : (
                  [...activities].reverse().map((act) => {
                    const isOutbound = act.direction === "OUTBOUND";
                    const isInternal = act.direction === "INTERNAL";
                    return (
                      <div
                        key={act.id}
                        className={`animate-card-in flex ${
                          isOutbound
                            ? "justify-end"
                            : isInternal
                            ? "justify-center"
                            : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[78%] rounded-xl px-4 py-3 text-[14px] ${
                            isOutbound
                              ? "bg-[var(--bg-obsidian)] text-white"
                              : isInternal
                              ? "border border-[var(--border-hairline)] bg-[var(--bg-band)] text-[var(--text-secondary)] text-[13px]"
                              : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                          }`}
                        >
                          <div
                            className={`mb-1 flex items-center gap-2 text-[12px] tabular-nums ${
                              isOutbound ? "text-white/70" : "text-[var(--text-muted)]"
                            }`}
                          >
                            <span>
                              {isOutbound
                                ? act.advisorName || "Advisor"
                                : isInternal
                                ? act.type.replace("_", " ")
                                : activeLead.fullName}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" strokeWidth={1.5} />
                              {new Date(act.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p>{act.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick Reply Templates Strip */}
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-2.5">
                <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                  Quick reply templates
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {QUICK_REPLY_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        setDraft(
                          fillTemplate(tpl.body, {
                            name: activeLead.fullName,
                            corridor: activeLead.corridor,
                            advisor: activeLead.advisor?.name || "Millennium Advisory",
                          })
                        )
                      }
                      className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-left transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                    >
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        {tpl.title}
                      </div>
                      <div className="truncate text-[12px] text-[var(--text-muted)]">
                        {tpl.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Composer */}
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Write a reply or pick a template above"
                    aria-label="Reply message"
                    className="flex-1 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={sending || !draft.trim()}
                      onClick={() => handleSend(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Send & WhatsApp
                    </button>
                    <button
                      type="button"
                      disabled={sending || !draft.trim()}
                      onClick={() => handleSend(false)}
                      className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                    >
                      Log reply
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : loadingLeads ? (
            <InboxThreadSkeleton />
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-[14px] text-[var(--text-muted)]">
              Select a conversation from the list.
            </div>
          )}
        </div>

        {/* Right 35%: Lead Conversation List */}
        <aside className="flex w-full flex-col bg-[var(--bg-canvas)] lg:w-[340px] xl:w-[380px]">
          <div className="space-y-3 border-b border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">All messages</h2>
              <SelectDropdown
                value={channelFilter}
                onChange={(val) => setChannelFilter(val as LeadSource | "ALL")}
                ariaLabel="Filter by channel"
                size="xs"
                tone="subtle"
                align="right"
                options={[
                  { value: "ALL", label: "All channels" },
                  { value: "WHATSAPP", label: "WhatsApp" },
                  { value: "IG_DM", label: "Instagram DM" },
                  { value: "META_AD", label: "Meta Ad" },
                  { value: "WALK_IN", label: "Walk-in" },
                ]}
              />
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations"
                aria-label="Search conversations"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-1.5 pl-9 pr-3 text-[13px] outline-none focus:border-[var(--bg-obsidian)] focus:bg-[var(--bg-canvas)]"
              />
            </div>
          </div>

          <div className="flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto">
            {loadingLeads ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-1.5 py-2">
                    <SkeletonBlock className="h-4 w-36" />
                    <SkeletonBlock className="h-3.5 w-full" />
                    <SkeletonBlock className="h-3 w-28" />
                  </div>
                ))}
              </div>
            ) : (
              filteredLeads.map((l) => {
                const active = l.id === selectedId;
                const liveSla = getLiveSlaState(
                  l.createdAt,
                  l.firstContactedAt,
                  nowMs,
                  l.stage
                );
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setSelectedId(l.id)}
                    className={`animate-fade-only flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-[background-color] duration-200 ease-out ${
                      active ? "bg-[var(--bg-band)]" : "hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                          {l.fullName}
                        </span>
                        {liveSla.active && (
                          <span
                            className={`tabular-nums shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                              liveSla.breached
                                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : liveSla.warning
                                ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {liveSla.label}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-[var(--text-secondary)]">
                        {l.latestMessage || l.notes}
                      </div>
                      <div className="mt-1 text-[12px] text-[var(--text-muted)]">
                        {SERVICES[l.service].shortLabel} · {l.corridor}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
