"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  KanbanSquare,
  MessageSquare,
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
  ChevronDown,
} from "lucide-react";
import type { AdvisorDTO } from "@/types/crm";
import type { ServiceKey } from "@/lib/domain";

interface AppShellProps {
  children: React.ReactNode;
  serviceCounts?: Partial<Record<ServiceKey, number>>;
  untouchedCount?: number;
  overdueCount?: number;
}

const PRIMARY_NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
  { href: "/inbox", label: "Inbox", icon: MessageSquare, badgeKey: "untouched" as const },
  { href: "/tasks", label: "Follow-ups", icon: CheckSquare, badgeKey: "overdue" as const },
  { href: "/campaigns", label: "Campaigns", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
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

export function AppShell({
  children,
  serviceCounts,
  untouchedCount = 0,
  overdueCount = 0,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/advisors").then((r) => r.json()),
    ])
      .then(([meData, advData]) => {
        if (!active) return;
        setCurrentUser(meData.advisor ?? null);
        setAdvisors(advData.advisors ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSwitchUser(advisorId: number) {
    setSwitcherOpen(false);
    await fetch("/api/auth/switch-demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ advisorId }),
    });
    const res = await fetch("/api/auth/me");
    const data = await res.json();
    setCurrentUser(data.advisor ?? null);
    router.refresh();
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-canvas)] px-4 py-5">
      <div className="space-y-6">
        {/* Brand wordmark */}
        <div className="flex items-center justify-between px-2">
          <Link href="/" className="flex items-center gap-2.5 text-[var(--text-primary)]">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--bg-obsidian)] text-[13px] font-semibold text-white">
              M
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.02em]">
              Millennium
            </span>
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

        {/* Primary navigation */}
        <nav aria-label="Main navigation" className="space-y-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const badge =
              item.badgeKey === "untouched"
                ? untouchedCount
                : item.badgeKey === "overdue"
                ? overdueCount
                : 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex h-9 items-center justify-between rounded-lg px-2.5 text-[14px] transition-[background-color,color] duration-150 ${
                  isActive
                    ? "bg-[var(--bg-band)] font-medium text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <span>{item.label}</span>
                </span>
                {badge > 0 && (
                  <span className="tabular-nums text-[13px] text-[var(--accent)] font-medium">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Services (mirrors Reference 1 Projects list) */}
        <div className="space-y-1.5">
          <div className="px-2.5 text-[13px] font-medium text-[var(--text-muted)]">
            Services
          </div>
          <div className="space-y-1">
            {SERVICE_NAV.map((srv) => {
              const Icon = srv.icon;
              const count = serviceCounts?.[srv.key];
              return (
                <Link
                  key={srv.key}
                  href={`/pipeline?service=${srv.key}`}
                  onClick={() => setMobileOpen(false)}
                  className="flex h-9 items-center justify-between rounded-lg px-2.5 text-[14px] text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.5} />
                    <span>{srv.label}</span>
                  </span>
                  {typeof count === "number" && (
                    <span className="tabular-nums text-[13px] text-[var(--text-muted)]">
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Team Members (mirrors Reference 1 Members list) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-[13px] font-medium text-[var(--text-muted)]">
              Advisors
            </span>
            <Link
              href="/settings"
              className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Rules
            </Link>
          </div>
          <div className="space-y-1.5 px-1">
            {advisors.slice(0, 5).map((adv) => (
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
        </div>
      </div>

      {/* Active user + quick demo role switcher */}
      <div className="relative border-t border-[var(--border-hairline)] pt-3">
        {switcherOpen && (
          <div className="absolute bottom-14 left-0 right-0 z-30 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-1.5 shadow-lg">
            <div className="px-2 py-1 text-[12px] font-medium text-[var(--text-muted)]">
              Switch workspace view
            </div>
            {advisors.map((adv) => (
              <button
                key={adv.id}
                type="button"
                onClick={() => handleSwitchUser(adv.id)}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-[var(--bg-subtle)] ${
                  currentUser?.id === adv.id
                    ? "bg-[var(--bg-band)] font-medium text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <span className="truncate">{adv.name}</span>
                <span className="text-[12px] text-[var(--text-muted)]">{adv.role}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-[var(--bg-subtle)]"
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
              style={{ backgroundColor: currentUser?.avatarColor || "#181817" }}
            >
              {initials(currentUser?.name || "KS")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                {currentUser?.name || "Kusum Sharma"}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
          </button>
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

  return (
    <div className="flex min-h-dvh w-full bg-[var(--bg-canvas)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[240px] shrink-0 border-r border-[var(--border-hairline)] lg:block">
        <div className="sticky top-0 h-dvh overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3 lg:hidden">
          <Link href="/" className="flex items-center gap-2 text-[var(--text-primary)]">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--bg-obsidian)] text-[13px] font-semibold text-white">
              M
            </span>
            <span className="text-[15px] font-semibold">Millennium</span>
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
              className="fixed inset-0 bg-black/35"
              onClick={() => setMobileOpen(false)}
            />
            <div className="relative z-10 h-full w-[260px] border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              {sidebarContent}
            </div>
          </div>
        )}

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
