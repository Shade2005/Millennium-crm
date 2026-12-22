"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  BarChart3,
  Settings,
  GraduationCap,
  Briefcase,
  Globe2,
  Plane,
  Menu,
  X,
  LogOut,
  Search,
  ChevronDown,
  ArrowLeftRight,
  Clock,
  FileBarChart2,
  CalendarClock,
  FolderKanban,
  FileText,
  Mail,
} from "lucide-react";
import { CommandPalette } from "@/components/CommandPalette";
import { AppShellSkeleton } from "@/components/Skeletons";
import { useToast } from "@/components/ToastProvider";
import type { AdvisorDTO } from "@/types/crm";
import type { ServiceKey } from "@/lib/domain";

interface AppShellProps {
  children: React.ReactNode;
  serviceCounts?: Partial<Record<ServiceKey, number>>;
  untouchedCount?: number;
  handoverCount?: number;
  overdueCount?: number;
  requireAdminPage?: boolean;
  requireOpsOrAdminPage?: boolean;
  onUserLoaded?: (user: AdvisorDTO) => void;
  onSelectLead?: (leadId: number) => void;
  onAddLead?: () => void;
}

const WORKSPACE_NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard, badgeKey: null as null | "handover" | "untouched" | "followups" },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare, badgeKey: null as null | "handover" | "untouched" | "followups" },
  { href: "/tasks", label: "Follow-ups", icon: CalendarClock, badgeKey: "followups" as const },
  { href: "/pipeline?quick=HANDOVER", label: "Handovers", icon: ArrowLeftRight, badgeKey: "handover" as const },
  { href: "/pipeline?quick=UNTOUCHED", label: "Untouched", icon: Clock, badgeKey: "untouched" as const },
];

const ADMIN_NAV = [
  { href: "/assign", label: "Assign leads", icon: ArrowLeftRight },
  { href: "/reports", label: "Reports", icon: FileBarChart2 },
  { href: "/processing", label: "Processing", icon: FolderKanban },
  { href: "/campaigns", label: "Campaigns", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

const PROCESSING_NAV = [
  { href: "/processing", label: "Contacts", icon: FolderKanban },
  { href: "/processing/tasks", label: "Tasks & Deadlines", icon: CheckSquare },
  { href: "/processing/documents", label: "Documents", icon: FileText },
  { href: "/processing/email", label: "Email Sync", icon: Mail },
];

const SERVICE_NAV: { key: ServiceKey; label: string; icon: React.ElementType }[] = [
  { key: "STUDY", label: "Study Abroad", icon: GraduationCap },
  { key: "WORK", label: "Work Abroad", icon: Briefcase },
  { key: "IMMIGRATION", label: "Immigration & PR", icon: Globe2 },
  { key: "VISIT", label: "Visit Visas", icon: Plane },
];

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

let cachedUser: AdvisorDTO | null = null;
let cachedAdvisors: AdvisorDTO[] = [];
let cachedFollowupsBadge = 0;
let cachedTeamCollapsed = false;

export function AppShell({
  children,
  serviceCounts,
  untouchedCount,
  handoverCount,
  overdueCount,
  requireAdminPage = false,
  requireOpsOrAdminPage = false,
  onUserLoaded,
  onSelectLead,
  onAddLead,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [liveFollowupsCount, setLiveFollowupsCount] = useState<number>(overdueCount ?? 0);

  useEffect(() => {
    if (typeof overdueCount === "number") {
      setLiveFollowupsCount(overdueCount);
    }
  }, [overdueCount]);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [teamCollapsed, setTeamCollapsed] = useState(cachedTeamCollapsed);
  const [servicesCollapsed, setServicesCollapsed] = useState(true);
  const [processingExpanded, setProcessingExpanded] = useState(
    () => pathname.startsWith("/processing")
  );
  const [currentQuick, setCurrentQuick] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(cachedUser);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>(cachedAdvisors);
  const [authChecked, setAuthChecked] = useState(Boolean(cachedUser));
  const knownApprovedIdsRef = useRef<Set<number> | null>(null);
  const knownPendingIdsRef = useRef<Set<number> | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("millennium_crm_team_collapsed");
      if (saved === "1") {
        cachedTeamCollapsed = true;
        setTeamCollapsed(true);
      }
    } catch {}
  }, []);

  function toggleTeamCollapsed() {
    setTeamCollapsed((prev) => {
      const next = !prev;
      cachedTeamCollapsed = next;
      try {
        localStorage.setItem("millennium_crm_team_collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  }

  useEffect(() => {
    setPendingHref(null);
    if (pathname.startsWith("/processing")) {
      setProcessingExpanded(true);
    }
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      setCurrentQuick(sp.get("quick"));
    }
  }, [pathname]);

  useEffect(() => {
    function handleShortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (cachedUser?.role === "ops") return;
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    let active = true;
    if (cachedUser) {
      if (requireAdminPage && cachedUser.role !== "admin") {
        router.replace(cachedUser.role === "ops" ? "/processing" : "/");
        return;
      }
      if (requireOpsOrAdminPage && cachedUser.role !== "admin" && cachedUser.role !== "ops") {
        router.replace("/");
        return;
      }
      if (cachedUser.role === "ops" && !pathname.startsWith("/processing")) {
        router.replace("/processing");
        return;
      }
      onUserLoaded?.(cachedUser);
    }

    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          const data = await res.json().catch(() => ({}));
          cachedUser = null;
          cachedAdvisors = [];
          router.replace(
            data?.code === "OFFICE_IP_REQUIRED"
              ? "/login?reason=office_ip"
              : "/login"
          );
          return null;
        }
        const data = await res.json();
        return data.advisor as AdvisorDTO | null;
      })
      .then(async (user) => {
        if (!active) return;
        if (!user) {
          cachedUser = null;
          cachedAdvisors = [];
          router.replace("/login");
          return;
        }
        cachedUser = user;
        if (requireAdminPage && user.role !== "admin") {
          router.replace(user.role === "ops" ? "/processing" : "/");
          return;
        }
        if (requireOpsOrAdminPage && user.role !== "admin" && user.role !== "ops") {
          router.replace("/");
          return;
        }
        if (user.role === "ops" && !pathname.startsWith("/processing")) {
          router.replace("/processing");
          return;
        }
        setCurrentUser(user);
        setAuthChecked(true);
        onUserLoaded?.(user);

        if (user.role === "admin" && cachedAdvisors.length === 0) {
          const advRes = await fetch("/api/advisors");
          if (advRes.ok && active) {
            const advData = await advRes.json();
            cachedAdvisors = advData.advisors ?? [];
            setAdvisors(cachedAdvisors);
          }
        }
      })
      .catch(() => {
        if (active) router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [requireAdminPage, router, onUserLoaded]);

  // Live background sync (sales leads & follow-ups only — skipped for Processing team)
  useEffect(() => {
    if (!authChecked || !currentUser || currentUser.role === "ops") return;
    let active = true;

    async function pollSync() {
      if (!active || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/leads/sync-state");
        if (!res.ok || !active) return;
        const data: {
          approvedLeads?: { id: number; fullName: string }[];
          pendingLeads?: { id: number; fullName: string }[];
          dueFollowupsCount?: number;
        } = await res.json();

        if (typeof data.dueFollowupsCount === "number") {
          setLiveFollowupsCount(data.dueFollowupsCount);
        }

        const approvedList = data.approvedLeads ?? [];
        const pendingList = data.pendingLeads ?? [];
        const nextApprovedIds = new Set(approvedList.map((l) => l.id));
        const nextPendingIds = new Set(pendingList.map((l) => l.id));

        if (knownApprovedIdsRef.current === null) {
          knownApprovedIdsRef.current = nextApprovedIds;
          knownPendingIdsRef.current = nextPendingIds;
          return;
        }

        const prevApproved = knownApprovedIdsRef.current;
        const prevPending = knownPendingIdsRef.current ?? new Set<number>();

        const newlyApproved = approvedList.filter((l) => !prevApproved.has(l.id));
        const newlyPending = pendingList.filter((l) => !prevPending.has(l.id));
        const removedApproved = Array.from(prevApproved).some(
          (id) => !nextApprovedIds.has(id)
        );

        knownApprovedIdsRef.current = nextApprovedIds;
        knownPendingIdsRef.current = nextPendingIds;

        if (currentUser?.role !== "admin" && newlyApproved.length > 0) {
          const first = newlyApproved[0];
          toast({
            message:
              newlyApproved.length === 1
                ? `Lead approved: ${first.fullName}`
                : `${newlyApproved.length} leads approved & assigned`,
            description: "Your view has been updated automatically.",
            tone: "success",
            durationMs: 5500,
          });
          window.dispatchEvent(new CustomEvent("crm:leads-changed"));
        } else if (currentUser?.role === "admin" && newlyPending.length > 0) {
          const first = newlyPending[0];
          toast({
            message:
              newlyPending.length === 1
                ? `New lead pending approval: ${first.fullName}`
                : `${newlyPending.length} new leads pending approval`,
            description: "Review in Assign leads to verify & approve.",
            durationMs: 5500,
          });
          window.dispatchEvent(new CustomEvent("crm:leads-changed"));
        } else if (newlyApproved.length > 0 || removedApproved) {
          window.dispatchEvent(new CustomEvent("crm:leads-changed"));
        }
      } catch {
        // Ignore transient network errors during background poll
      }
    }

    pollSync();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") pollSync();
    }, 60000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") pollSync();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authChecked, currentUser, toast]);

  async function handleLogout() {
    cachedUser = null;
    cachedAdvisors = [];
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const isAdmin = currentUser?.role === "admin";
  const isOps = currentUser?.role === "ops";

  const renderNavLink = (item: {
    href: string;
    label: string;
    icon: React.ElementType;
    badgeKey?: "handover" | "untouched" | "followups" | null;
  }) => {
    const Icon = item.icon;
    const isPipelineQuick = item.href.startsWith("/pipeline?quick=");
    const quickTarget = isPipelineQuick ? item.href.split("quick=")[1] : null;
    const isCurrentRoute = isPipelineQuick
      ? pathname === "/pipeline" && currentQuick === quickTarget
      : item.href === "/pipeline"
      ? pathname === "/pipeline" && !currentQuick
      : item.href === "/processing"
      ? pathname === "/processing"
      : item.href === "/"
      ? pathname === "/"
      : pathname.startsWith(item.href);

    const isPending = pendingHref === item.href;
    const isActive = pendingHref ? isPending : isCurrentRoute;
    const badge =
      item.badgeKey === "handover"
        ? handoverCount ?? 0
        : item.badgeKey === "untouched"
        ? untouchedCount ?? 0
        : item.badgeKey === "followups"
        ? liveFollowupsCount
        : 0;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => {
          setMobileOpen(false);
          if (isPipelineQuick && quickTarget) {
            setCurrentQuick(quickTarget);
          } else if (item.href === "/pipeline") {
            setCurrentQuick(null);
          }
          if (!isCurrentRoute) setPendingHref(item.href);
        }}
        className={`group relative flex h-9 items-center justify-between rounded-lg px-2.5 text-[14px] transition-[background-color,color] duration-150 ${
          isActive
            ? "bg-[var(--brand-blue-soft)] font-medium text-[var(--brand-blue)]"
            : "text-[var(--text-secondary)] hover:bg-[var(--brand-blue-soft)] hover:font-medium hover:text-[var(--brand-blue)]"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--brand-blue)] transition-opacity duration-150 ${
            isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        />
        <span className="flex items-center gap-2.5">
          <Icon
            className={`h-4 w-4 transition-colors duration-150 ${
              isActive
                ? "text-[var(--brand-blue)]"
                : "text-[var(--text-muted)] group-hover:text-[var(--brand-blue)]"
            }`}
            strokeWidth={1.5}
          />
          <span>{item.label}</span>
        </span>
        {badge > 0 && (
          <span
            className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
              item.badgeKey === "handover"
                ? "bg-amber-100 text-amber-800"
                : "bg-[var(--brand-red-soft)] text-[var(--brand-red)]"
            }`}
          >
            {badge}
          </span>
        )}
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-canvas)] px-4 py-5">
      <div className="space-y-6">
        {/* Brand wordmark */}
        <div className="flex items-center justify-between px-2">
          <Link href={isOps ? "/processing" : "/"} className="flex items-center">
            <img
              src="/millennium-logo.png"
              alt="Millennium Advisory"
              className="h-14 w-auto max-w-[192px] object-contain"
            />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Global Command Palette Trigger (Sales & Admin only) */}
        {!isOps && (
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setPaletteOpen(true);
          }}
          className="flex w-full items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[13px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Quick jump...</span>
          </span>
          <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            ⌘K
          </kbd>
        </button>
        )}

        {/* Primary navigation */}
        {isOps ? (
          <div className="space-y-1.5">
            <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Processing Team
            </div>
            <nav aria-label="Processing navigation" className="space-y-1">
              {PROCESSING_NAV.map(renderNavLink)}
            </nav>
          </div>
        ) : (
        <div className="space-y-1.5">
          <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {isAdmin ? "Workspace" : "My Work"}
          </div>
          <nav aria-label="Main navigation" className="space-y-1">
            {WORKSPACE_NAV.map(renderNavLink)}
            {!isAdmin &&
              renderNavLink({
                href: "/reports",
                label: "Reports",
                icon: FileBarChart2,
                badgeKey: null,
              })}
          </nav>
        </div>
        )}

        {/* Admin Management */}
        {isAdmin && (
          <div className="space-y-1.5">
            <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Management
            </div>
            <nav aria-label="Admin navigation" className="space-y-1">
              {ADMIN_NAV.map((item) => {
                if (item.href !== "/processing") {
                  return renderNavLink(item);
                }
                const Icon = item.icon;
                const inProcessing = pathname.startsWith("/processing");
                return (
                  <div key="/processing" className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setProcessingExpanded((prev) => !prev)}
                      aria-expanded={processingExpanded}
                      className={`group relative flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-[14px] transition-[background-color,color] duration-150 ${
                        inProcessing
                          ? "bg-[var(--brand-blue-soft)] font-medium text-[var(--brand-blue)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--brand-blue-soft)] hover:font-medium hover:text-[var(--brand-blue)]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--brand-blue)] transition-opacity duration-150 ${
                          inProcessing ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        }`}
                      />
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 transition-colors duration-150 ${
                            inProcessing
                              ? "text-[var(--brand-blue)]"
                              : "text-[var(--text-muted)] group-hover:text-[var(--brand-blue)]"
                          }`}
                          strokeWidth={1.5}
                        />
                        <span>{item.label}</span>
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          processingExpanded ? "rotate-0" : "-rotate-90"
                        } ${
                          inProcessing
                            ? "text-[var(--brand-blue)]"
                            : "text-[var(--text-muted)] group-hover:text-[var(--brand-blue)]"
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>
                    {processingExpanded && (
                      <div className="animate-fade-in ml-3 space-y-1 border-l border-[var(--border-hairline)] pl-2">
                        {PROCESSING_NAV.map(renderNavLink)}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        )}

        {/* Filter by Service (collapsible — hidden for Processing team) */}
        {!isOps && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setServicesCollapsed((prev) => !prev)}
            aria-expanded={!servicesCollapsed}
            className="flex w-full items-center gap-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                servicesCollapsed ? "-rotate-90" : ""
              }`}
              strokeWidth={1.75}
            />
            <span>Filter by Service</span>
          </button>
          {!servicesCollapsed && (
            <div className="animate-fade-in space-y-1">
              {SERVICE_NAV.map((srv) => {
                const Icon = srv.icon;
                const count = serviceCounts?.[srv.key];
                return (
                  <Link
                    key={srv.key}
                    href={`/pipeline?service=${srv.key}`}
                    onClick={() => setMobileOpen(false)}
                    className="group relative flex h-9 items-center justify-between rounded-lg px-2.5 text-[14px] text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--brand-blue-soft)] hover:font-medium hover:text-[var(--brand-blue)]"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--brand-blue)] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                    />
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className="h-4 w-4 text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--brand-blue)]"
                        strokeWidth={1.5}
                      />
                      <span>{srv.label}</span>
                    </span>
                    {typeof count === "number" && (
                      <span className="tabular-nums text-[13px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--brand-blue)]">
                        {count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Sales Team (Admin only) */}
        {isAdmin &&
          (() => {
            const salesTeam = advisors.filter((adv) => adv.role === "advisor");
            if (salesTeam.length === 0) return null;
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-2.5">
                  <button
                    type="button"
                    onClick={toggleTeamCollapsed}
                    aria-expanded={!teamCollapsed}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        teamCollapsed ? "-rotate-90" : ""
                      }`}
                      strokeWidth={1.75}
                    />
                    <span>Team</span>
                    <span className="tabular-nums text-[12px] opacity-75">
                      ({salesTeam.length})
                    </span>
                  </button>
                  <Link
                    href="/settings"
                    onClick={() => setMobileOpen(false)}
                    className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Manage
                  </Link>
                </div>
                {!teamCollapsed && (
                  <div className="animate-fade-in space-y-1.5 px-1">
                    {salesTeam.slice(0, 6).map((adv) => (
                      <Link
                        key={adv.id}
                        href={`/pipeline?advisorId=${adv.id}`}
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-[background-color] duration-150 hover:bg-[var(--bg-subtle)]"
                      >
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
                          style={{ backgroundColor: adv.avatarColor }}
                        >
                          {initials(adv.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                            {adv.name}
                          </div>
                          <div className="truncate text-[12px] text-[var(--text-muted)]">
                            {adv.title}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
      </div>

      {/* Signed-in user footer */}
      <div className="border-t border-[var(--border-hairline)] pt-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 flex-1 items-center gap-2 p-1">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
              style={{ backgroundColor: currentUser?.avatarColor || "#181817" }}
            >
              {initials(currentUser?.name || "U")}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                {currentUser?.name || "Loading..."}
              </div>
              <div className="truncate text-[12px] text-[var(--text-muted)]">
                {currentUser?.role === "admin" ? "Admin" : "Sales Advisor"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );

  if (!authChecked) {
    return <AppShellSkeleton pathname={pathname} />;
  }

  return (
    <div className="flex min-h-dvh w-full bg-[var(--bg-canvas)]">
      {pendingHref && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 z-[120] h-[2.5px] overflow-hidden bg-[var(--brand-blue-soft)]"
        >
          <div className="h-full w-1/2 animate-pulse bg-[var(--brand-blue)]" />
        </div>
      )}
      {/* Desktop Sidebar */}
      <aside className="hidden w-[240px] shrink-0 border-r border-[var(--border-hairline)] lg:block">
        <div className="flex h-[3px] w-full" aria-hidden="true">
          <span className="h-full w-[72%] bg-[var(--brand-blue)]" />
          <span className="h-full w-[28%] bg-[var(--brand-red)]" />
        </div>
        <div className="scrollbar-hover-only sticky top-0 h-[calc(100dvh-3px)] overflow-y-auto">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3 lg:hidden">
          <Link href="/" className="flex items-center">
            <img
              src="/millennium-logo.png"
              alt="Millennium Advisory"
              className="h-11 w-auto object-contain"
            />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-lg border border-[var(--border-hairline)] p-2 text-[var(--text-primary)]"
          >
            <Menu className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </header>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="animate-fade-only fixed inset-0 bg-black/35 backdrop-blur-[1px]"
              onClick={() => setMobileOpen(false)}
            />
            <div className="animate-fade-in relative z-10 h-full w-[260px] border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              {sidebarContent}
            </div>
          </div>
        )}

        <main key={pathname} className="animate-fade-only flex min-w-0 flex-1 flex-col">
          {children}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        isAdmin={isAdmin}
        onSelectLead={onSelectLead}
        onAddLead={onAddLead}
      />
    </div>
  );
}
