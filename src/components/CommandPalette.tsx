"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  User,
  Plus,
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  BarChart3,
  Settings,
  GraduationCap,
  Briefcase,
  Globe2,
  Plane,
  ArrowRight,
  CornerDownLeft,
  ArrowLeftRight,
} from "lucide-react";
import { SERVICES, type ServiceKey } from "@/lib/domain";
import type { LeadSummaryDTO } from "@/types/crm";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  onSelectLead?: (leadId: number) => void;
  onAddLead?: () => void;
}

interface PaletteItem {
  id: string;
  group: "Leads" | "Quick actions" | "Navigation";
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ElementType;
  run: () => void;
}

let cachedPaletteLeads: LeadSummaryDTO[] | null = null;
let cachedPaletteAt = 0;

export function CommandPalette({
  open,
  onClose,
  isAdmin,
  onSelectLead,
  onAddLead,
}: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState<LeadSummaryDTO[]>(cachedPaletteLeads ?? []);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);

    if (cachedPaletteLeads) {
      setLeads(cachedPaletteLeads);
    }

    // Refresh in background (skip if fetched < 15s ago)
    if (cachedPaletteLeads && Date.now() - cachedPaletteAt < 15000) {
      setLoading(false);
      return;
    }

    let active = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    setLoading(!cachedPaletteLeads);

    fetch("/api/leads", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { leads: [] }))
      .then((data) => {
        if (!active) return;
        const list: LeadSummaryDTO[] = data.leads ?? [];
        cachedPaletteLeads = list;
        cachedPaletteAt = Date.now();
        setLeads(list);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeoutId);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();

    const matchedLeads = leads
      .filter((l) => {
        if (!q) return true;
        return `${l.fullName} ${l.phone} ${l.corridor} ${l.stage} ${l.campaignName} ${l.language}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, q ? 8 : 5)
      .map<PaletteItem>((l) => ({
        id: `lead-${l.id}`,
        group: "Leads",
        title: l.fullName,
        subtitle: `${SERVICES[l.service].shortLabel} · ${l.corridor} · ${l.phone}`,
        badge: l.stage,
        icon: User,
        run: () => {
          onClose();
          if (onSelectLead) {
            onSelectLead(l.id);
          } else {
            router.push(`/pipeline?lead=${l.id}`);
          }
        },
      }));

    const actions: PaletteItem[] = [
      {
        id: "action-add-lead",
        group: "Quick actions",
        title: "Add new lead",
        subtitle: "Create a mobility case and auto-route to an advisor",
        icon: Plus,
        run: () => {
          onClose();
          if (onAddLead) {
            onAddLead();
          } else {
            router.push("/pipeline?add=1");
          }
        },
      },
      {
        id: "action-sla",
        group: "Quick actions",
        title: "Open 15-min SLA & follow-up queue",
        subtitle: "Jump to untouched and overdue leads",
        icon: CheckSquare,
        run: () => {
          onClose();
          router.push("/tasks");
        },
      },
    ];

    const nav: PaletteItem[] = [
      {
        id: "nav-overview",
        group: "Navigation",
        title: "Overview",
        subtitle: "KPIs, priority queue & revenue summary",
        icon: LayoutDashboard,
        run: () => {
          onClose();
          router.push("/");
        },
      },
      {
        id: "nav-pipeline",
        group: "Navigation",
        title: "Sales Pipeline",
        subtitle: "Kanban & table views across services",
        icon: KanbanSquare,
        run: () => {
          onClose();
          router.push("/pipeline");
        },
      },
      ...(
        [
          { key: "STUDY", label: "Study Abroad pipeline", icon: GraduationCap },
          { key: "WORK", label: "Work Abroad pipeline", icon: Briefcase },
          { key: "IMMIGRATION", label: "Immigration & PR pipeline", icon: Globe2 },
          { key: "VISIT", label: "Visit Visas pipeline", icon: Plane },
        ] as { key: ServiceKey; label: string; icon: React.ElementType }[]
      ).map<PaletteItem>((s) => ({
        id: `nav-srv-${s.key}`,
        group: "Navigation",
        title: s.label,
        subtitle: "Filter pipeline by service",
        icon: s.icon,
        run: () => {
          onClose();
          router.push(`/pipeline?service=${s.key}`);
        },
      })),
      ...(isAdmin
        ? [
            {
              id: "nav-campaigns",
              group: "Navigation" as const,
              title: "Campaigns & ROI",
              subtitle: "Meta Ads spend, CPL & retainer ROAS",
              icon: BarChart3,
              run: () => {
                onClose();
                router.push("/campaigns");
              },
            },
            {
              id: "nav-assign",
              group: "Navigation" as const,
              title: "Assign & arrange leads",
              subtitle: "Manually assign advisors and reorder queue",
              icon: ArrowLeftRight,
              run: () => {
                onClose();
                router.push("/assign");
              },
            },
            {
              id: "nav-settings",
              group: "Navigation" as const,
              title: "Settings & Routing Rules",
              subtitle: "Advisors, language routing & webhooks",
              icon: Settings,
              run: () => {
                onClose();
                router.push("/settings");
              },
            },
          ]
        : []),
    ];

    const filteredActions = q
      ? actions.filter((a) => `${a.title} ${a.subtitle}`.toLowerCase().includes(q))
      : actions;
    const filteredNav = q
      ? nav.filter((n) => `${n.title} ${n.subtitle}`.toLowerCase().includes(q))
      : nav.slice(0, 4);

    return [...matchedLeads, ...filteredActions, ...filteredNav];
  }, [leads, query, isAdmin, onClose, onSelectLead, onAddLead, router]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          items.length ? (i - 1 + items.length) % items.length : 0
        );
      } else if (e.key === "Enter" && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].run();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  const groups: ("Leads" | "Quick actions" | "Navigation")[] = [
    "Leads",
    "Quick actions",
    "Navigation",
  ];

  let runningIdx = -1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="animate-fade-only fixed inset-0 z-[90] flex items-start justify-center bg-black/35 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-[560px] overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a client (name, phone, corridor) or run an action..."
            className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-band)] hover:text-[var(--text-primary)]"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {loading && leads.length === 0 && (
            <div className="mb-1 px-2.5 py-1.5 text-[12px] text-[var(--text-muted)]">
              Loading cases...
            </div>
          )}
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center text-[13px] text-[var(--text-muted)]">
              No matching leads or actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groups.map((grp) => {
              const groupItems = items.filter((it) => it.group === grp);
              if (groupItems.length === 0) return null;
              return (
                <div key={grp} className="mb-2 last:mb-0">
                  <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    {grp}
                  </div>
                  {groupItems.map((it) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const Icon = it.icon;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => it.run()}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                          active
                            ? "bg-[var(--bg-obsidian)] text-white"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-white/80" : "text-[var(--text-muted)]"
                            }`}
                            strokeWidth={1.5}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium">{it.title}</div>
                            {it.subtitle && (
                              <div
                                className={`truncate text-[12px] ${
                                  active ? "text-white/70" : "text-[var(--text-muted)]"
                                }`}
                              >
                                {it.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {it.badge && (
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                active
                                  ? "bg-white/15 text-white"
                                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {it.badge}
                            </span>
                          )}
                          <ArrowRight
                            className={`h-3.5 w-3.5 ${
                              active ? "text-white/80" : "text-[var(--text-muted)] opacity-0"
                            }`}
                            strokeWidth={1.5}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <CornerDownLeft className="h-3 w-3" strokeWidth={1.5} />
            Enter to open
          </span>
          <span>↑↓ Navigate · ⌘K / Ctrl+K anytime</span>
        </div>
      </div>
    </div>
  );
}
