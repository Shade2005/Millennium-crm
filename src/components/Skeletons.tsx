"use client";

import React from "react";

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-lg ${className}`}
    />
  );
}

/**
 * Matches Overview (3-col, p-5, 3 lines) OR Campaigns (5-col, p-4, 2 lines) exactly.
 */
export function KpiStripSkeleton({ count = 3 }: { count?: 3 | 5 }) {
  if (count === 5) {
    return (
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4"
          >
            <SkeletonBlock className="h-[19px] w-24" />
            <SkeletonBlock className="mt-1 h-[32px] w-28" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-5"
        >
          <SkeletonBlock className="h-[18px] w-28" />
          <SkeletonBlock className="mt-2 h-[40px] w-32" />
          <SkeletonBlock className="mt-2 h-[18px] w-48" />
        </div>
      ))}
    </div>
  );
}

/**
 * Matches RevenueSpendChart: legend bar + 4 horizontal service rows (h-2.5 + h-1.5).
 */
export function RevenueChartSkeleton() {
  const widths = [
    { rev: "w-[82%]", spend: "w-[36%]" },
    { rev: "w-[68%]", spend: "w-[44%]" },
    { rev: "w-[54%]", spend: "w-[22%]" },
    { rev: "w-[38%]", spend: "w-[18%]" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <SkeletonBlock className="h-4 w-28" />
          <SkeletonBlock className="h-4 w-24" />
        </div>
        <SkeletonBlock className="h-4 w-20" />
      </div>

      <div className="space-y-3.5">
        {widths.map((w, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-4 w-32" />
                <SkeletonBlock className="h-3.5 w-24" />
              </div>
              <SkeletonBlock className="h-4 w-20" />
            </div>
            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--bg-subtle)]">
                <SkeletonBlock className={`h-full rounded-sm ${w.rev}`} />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-[var(--bg-subtle)]">
                  <SkeletonBlock className={`h-full rounded-sm ${w.spend}`} />
                </div>
                <SkeletonBlock className="h-3.5 w-16" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Matches Overview right-hand Priority Follow-ups list items.
 */
export function PriorityQueueSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-[var(--border-hairline)] p-3"
        >
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-4 w-4 shrink-0 rounded-full" />
            <SkeletonBlock className="h-4 w-36" />
          </div>
          <SkeletonBlock className="mt-1.5 ml-6 h-3.5 w-48" />
          <SkeletonBlock className="mt-1 ml-6 h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

/**
 * Matches Overview Advisor Performance leaderboard rows.
 */
export function LeaderboardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3 last:border-0 last:pb-0"
        >
          <div className="space-y-1.5">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-3 w-44" />
          </div>
          <SkeletonBlock className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

/**
 * Matches Pipeline Telemetry Band: WeeklyLeadsChart (h-124) + RadialTickGauge (240x124) + 2 KPIs.
 */
export function PipelineTelemetrySkeleton() {
  const barPairs = [
    [44, 62],
    [52, 78],
    [36, 56],
    [60, 84],
    [48, 70],
  ];

  return (
    <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
      {/* Weekly bar chart slot */}
      <div className="md:col-span-4">
        <div className="mb-3 flex items-center justify-between">
          <SkeletonBlock className="h-4 w-32" />
          <SkeletonBlock className="h-3.5 w-20" />
        </div>
        <div className="flex h-[124px] w-full max-w-[300px] items-end justify-between gap-3 px-4 pb-5 pt-2">
          {barPairs.map(([h1, h2], i) => (
            <div key={i} className="flex items-end gap-1">
              <div
                className="skeleton-shimmer w-3.5 rounded-t-xs"
                style={{ height: `${h1}px` }}
              />
              <div
                className="skeleton-shimmer w-3.5 rounded-t-xs"
                style={{ height: `${h2}px` }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Radial tick gauge slot */}
      <div className="flex justify-center md:col-span-4">
        <div className="flex h-[124px] w-[240px] flex-col items-center justify-center gap-2">
          <div className="skeleton-shimmer h-[76px] w-[152px] rounded-t-full" />
          <SkeletonBlock className="h-3.5 w-32" />
        </div>
      </div>

      {/* 2 right KPIs */}
      <div className="grid grid-cols-2 gap-4 md:col-span-4">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-16" />
          <SkeletonBlock className="h-4 w-32" />
        </div>
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-28" />
          <SkeletonBlock className="h-4 w-32" />
        </div>
      </div>
    </div>
  );
}

/**
 * Matches table rows with sticky <th> first column (title + subtitle) and aligned data columns.
 */
export function TableRowsSkeleton({
  rows = 6,
  cols = 6,
  hasSelectCols = false,
}: {
  rows?: number;
  cols?: number;
  hasSelectCols?: boolean;
}) {
  return (
    <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          <th className="py-3 pr-4">
            <SkeletonBlock className="h-4 w-36" />
            <SkeletonBlock className="mt-1.5 h-3 w-24" />
          </th>
          {Array.from({ length: cols - 1 }).map((__, idx) => {
            const c = idx + 1;
            const isLast = c === cols - 1;
            const isSelect = hasSelectCols && (c === 2 || c === 4);
            return (
              <td
                key={c}
                className={`py-3 ${isLast ? "pl-3 text-right" : "px-3"}`}
              >
                <SkeletonBlock
                  className={
                    isSelect
                      ? "h-7 w-28 rounded-md"
                      : isLast
                      ? "ml-auto h-4 w-20"
                      : "h-4 w-24"
                  }
                />
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  );
}

/**
 * Matches Pipeline Kanban columns (6 unified stages by default, w-[276px] each, real card structure).
 */
export function KanbanBoardSkeleton({ columns = 6 }: { columns?: number }) {
  return (
    <div className="flex flex-1 overflow-x-auto px-6 py-6">
      <div className="flex min-h-full min-w-max flex-1 gap-4">
        {Array.from({ length: columns }).map((_, col) => (
          <div key={col} className="flex w-[276px] shrink-0 flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <SkeletonBlock className="h-5 w-28" />
              <SkeletonBlock className="h-6 w-11 rounded-md" />
            </div>
            <div className="flex min-h-[360px] flex-1 flex-col gap-3 rounded-xl bg-[var(--bg-subtle)] p-2">
              {Array.from({ length: col % 2 === 0 ? 3 : 2 }).map((__, card) => (
                <div
                  key={card}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <SkeletonBlock className="h-[18px] w-32" />
                    {col === 0 && (
                      <SkeletonBlock className="h-[18px] w-14 rounded-full" />
                    )}
                  </div>
                  <SkeletonBlock className="mt-2 h-3.5 w-44" />
                  <div className="mt-3.5 flex items-center justify-between">
                    <SkeletonBlock className="h-5 w-16 rounded" />
                    <div className="flex items-center gap-2">
                      <SkeletonBlock className="h-4 w-7" />
                      <SkeletonBlock className="h-4 w-9" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Matches LeadDetailDrawer 1:1: header + quick actions + 3 tabs + 2-col control grid + metadata + note + timeline + footer.
 */
export function DrawerSkeleton() {
  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="border-b border-[var(--border-hairline)] px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <SkeletonBlock className="h-6 w-44" />
            <SkeletonBlock className="h-4 w-60" />
          </div>
          <div className="flex items-center gap-1.5">
            <SkeletonBlock className="h-7 w-16 rounded-lg" />
            <SkeletonBlock className="h-7 w-7 rounded-lg" />
            <SkeletonBlock className="h-7 w-7 rounded-lg" />
          </div>
        </div>
        {/* Quick actions */}
        <div className="mt-4 flex flex-wrap gap-2">
          <SkeletonBlock className="h-8 w-32 rounded-lg" />
          <SkeletonBlock className="h-8 w-28 rounded-lg" />
          <SkeletonBlock className="h-8 w-32 rounded-lg" />
        </div>
        {/* 3 Segmented tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          <SkeletonBlock className="h-7 w-full rounded-md" />
          <SkeletonBlock className="h-7 w-full rounded-md" />
          <SkeletonBlock className="h-7 w-full rounded-md" />
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-6 overflow-hidden px-6 py-5">
        {/* Editable 2-col control box */}
        <div className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-band)] p-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <SkeletonBlock className="h-3 w-20" />
              <SkeletonBlock className="h-8 w-full rounded-lg" />
            </div>
          ))}
          <div className="space-y-1.5 sm:col-span-2">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-8 w-full rounded-lg" />
          </div>
        </div>

        {/* Attribution metadata */}
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex justify-between">
              <SkeletonBlock className="h-3.5 w-20" />
              <SkeletonBlock className="h-3.5 w-36" />
            </div>
          ))}
        </div>

        {/* Note box */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
          <SkeletonBlock className="h-4 w-36" />
          <SkeletonBlock className="h-14 w-full rounded-lg" />
          <div className="flex gap-2">
            <SkeletonBlock className="h-8 w-24 rounded-lg" />
            <SkeletonBlock className="h-8 w-24 rounded-lg" />
          </div>
        </div>

        {/* Timeline */}
        <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-4 w-28" />
            <div className="flex gap-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-5 w-12 rounded-md" />
              ))}
            </div>
          </div>
          <SkeletonBlock className="h-16 w-full rounded-xl" />
          <SkeletonBlock className="h-16 w-full rounded-xl" />
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-6 py-3">
        <SkeletonBlock className="h-3.5 w-56" />
        <SkeletonBlock className="h-3.5 w-16" />
      </div>
    </div>
  );
}

/**
 * Matches Tasks / SLA Queue 4-section layout (Untouched, Overdue, Due today, Expiring docs).
 */
export function TasksQueueSkeleton() {
  const sectionRows = [2, 2, 1, 1];
  return (
    <div className="space-y-6">
      {sectionRows.map((rowCount, i) => (
        <section
          key={i}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <SkeletonBlock className="h-4 w-4 rounded-full" />
              <div className="space-y-1.5">
                <SkeletonBlock className="h-5 w-52" />
                <SkeletonBlock className="h-3.5 w-64" />
              </div>
            </div>
            <SkeletonBlock className="h-7 w-9 rounded-md" />
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {Array.from({ length: rowCount }).map((__, r) => (
              <div
                key={r}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <SkeletonBlock className="h-4 w-36" />
                    {i === 0 && (
                      <SkeletonBlock className="h-4 w-16 rounded-full" />
                    )}
                  </div>
                  <SkeletonBlock className="h-3.5 w-60" />
                </div>
                <div className="flex gap-2">
                  <SkeletonBlock className="h-8 w-24 rounded-lg" />
                  {i === 0 && <SkeletonBlock className="h-8 w-32 rounded-lg" />}
                  <SkeletonBlock className="h-8 w-24 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * Matches Inbox left 65% active thread (header + messages + 6 quick-reply templates + composer).
 */
export function InboxThreadSkeleton() {
  return (
    <>
      {/* Thread header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="h-4 w-16 rounded-full" />
          </div>
          <SkeletonBlock className="h-3.5 w-64" />
        </div>
        <SkeletonBlock className="h-9 w-36 rounded-lg" />
      </div>

      {/* Messages area */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-subtle)] px-6 py-5">
        <SkeletonBlock className="h-16 w-[62%] rounded-xl" />
        <SkeletonBlock className="ml-auto h-16 w-[54%] rounded-xl" />
        <SkeletonBlock className="mx-auto h-10 w-[44%] rounded-xl" />
        <SkeletonBlock className="h-16 w-[58%] rounded-xl" />
      </div>

      {/* Quick reply templates strip */}
      <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-2.5">
        <SkeletonBlock className="mb-2 h-3.5 w-32" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-2"
            >
              <SkeletonBlock className="h-3.5 w-24" />
              <SkeletonBlock className="mt-1 h-3 w-32" />
            </div>
          ))}
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <SkeletonBlock className="h-14 flex-1 rounded-lg" />
          <div className="flex gap-2">
            <SkeletonBlock className="h-9 w-36 rounded-lg" />
            <SkeletonBlock className="h-9 w-24 rounded-lg" />
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * Matches Campaigns 9-column attribution table with identical column proportions.
 */
export function CampaignTableSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          <th className="py-3 pr-4">
            <SkeletonBlock className="h-[19px] w-52" />
            <SkeletonBlock className="mt-1 h-[17px] w-36" />
          </th>
          <td className="py-3 px-3">
            <SkeletonBlock className="h-[19px] w-14" />
          </td>
          <td className="py-3 px-3">
            <SkeletonBlock className="h-[19px] w-20" />
          </td>
          <td className="py-3 px-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-16" />
          </td>
          <td className="py-3 px-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-10" />
          </td>
          <td className="py-3 px-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-14" />
          </td>
          <td className="py-3 px-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-10" />
          </td>
          <td className="py-3 px-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-8" />
          </td>
          <td className="py-3 pl-3 text-right">
            <SkeletonBlock className="ml-auto h-[19px] w-20" />
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/**
 * Matches Settings Team & User Roles 5-column table.
 */
export function SettingsTeamTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          <th className="py-3 pr-4">
            <SkeletonBlock className="h-[19px] w-36" />
            <SkeletonBlock className="mt-1 h-[17px] w-52" />
          </th>
          <td className="py-3 px-3">
            <SkeletonBlock className="h-[19px] w-24" />
          </td>
          <td className="py-3 px-3">
            <SkeletonBlock className="h-[19px] w-40" />
          </td>
          <td className="py-3 px-3">
            <SkeletonBlock className="h-[19px] w-14" />
          </td>
          <td className="py-3 pl-3 text-right">
            <div className="inline-flex items-center gap-1.5">
              <SkeletonBlock className="h-7 w-7 rounded-md" />
              <SkeletonBlock className="h-7 w-7 rounded-md" />
            </div>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/**
 * Matches Settings Smart Lead Routing Rules list rows.
 */
export function SettingsRoutingListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[var(--border-hairline)] text-[13px]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <SkeletonBlock className="h-[19px] w-28" />
            <SkeletonBlock className="h-[19px] w-20" />
            <SkeletonBlock className="h-[19px] w-32" />
          </div>
          <SkeletonBlock className="h-7 w-7 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Route-aware AppShell skeleton matching sidebar + exact current page layout.
 */
export function AppShellSkeleton({ pathname = "/" }: { pathname?: string }) {
  const isPipeline = pathname.startsWith("/pipeline");
  const isInbox = pathname.startsWith("/inbox");
  const isTasks = pathname.startsWith("/tasks");
  const isCampaigns = pathname.startsWith("/campaigns");
  const isSettings = pathname.startsWith("/settings");

  return (
    <div className="flex min-h-dvh w-full bg-[var(--bg-canvas)]">
      {/* Desktop Sidebar mirroring AppShell */}
      <aside className="hidden w-[240px] shrink-0 border-r border-[var(--border-hairline)] lg:block">
        <div className="flex h-dvh flex-col justify-between px-4 py-5">
          <div className="space-y-6">
            <div className="flex items-center gap-2.5 px-2">
              <SkeletonBlock className="h-7 w-7 rounded-md" />
              <SkeletonBlock className="h-5 w-24" />
            </div>
            <SkeletonBlock className="h-8 w-full rounded-lg" />
            <div className="space-y-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-9 w-full rounded-lg" />
              ))}
            </div>
            <div className="space-y-1.5">
              <SkeletonBlock className="mx-2.5 h-3.5 w-16" />
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-9 w-full rounded-lg" />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
            <SkeletonBlock className="h-7 w-7 rounded-full" />
            <div className="flex-1 space-y-1">
              <SkeletonBlock className="h-3.5 w-24" />
              <SkeletonBlock className="h-3 w-16" />
            </div>
          </div>
        </div>
      </aside>

      {/* Route-matched Main Area */}
      <div className="min-w-0 flex-1">
        {isPipeline ? (
          <div className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-3.5">
              <div className="flex items-center gap-3">
                <SkeletonBlock className="h-9 w-60" />
                <SkeletonBlock className="h-9 w-72" />
              </div>
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-9 w-32" />
                <SkeletonBlock className="h-9 w-24" />
              </div>
            </div>
            <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-6 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-7 w-24" />
              ))}
            </div>
            <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-band)] px-6 py-5">
              <PipelineTelemetrySkeleton />
            </div>
            <KanbanBoardSkeleton columns={6} />
          </div>
        ) : isInbox ? (
          <div className="flex h-dvh flex-col lg:flex-row">
            <div className="flex min-w-0 flex-1 flex-col border-r border-[var(--border-hairline)]">
              <InboxThreadSkeleton />
            </div>
            <div className="w-full space-y-3 p-4 lg:w-[340px] xl:w-[380px]">
              <SkeletonBlock className="h-6 w-28" />
              <SkeletonBlock className="h-9 w-full" />
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
                  <SkeletonBlock className="h-4 w-36" />
                  <SkeletonBlock className="h-3.5 w-full" />
                  <SkeletonBlock className="h-3 w-28" />
                </div>
              ))}
            </div>
          </div>
        ) : isTasks ? (
          <div className="mx-auto max-w-[1200px] px-6 py-6">
            <div className="mb-6 space-y-1.5">
              <SkeletonBlock className="h-7 w-56" />
              <SkeletonBlock className="h-4 w-96" />
            </div>
            <TasksQueueSkeleton />
          </div>
        ) : isCampaigns ? (
          <div className="mx-auto max-w-[1400px] px-6 py-6">
            <div className="mb-6 space-y-1.5">
              <SkeletonBlock className="h-7 w-48" />
              <SkeletonBlock className="h-4 w-96" />
            </div>
            <KpiStripSkeleton count={5} />
            <SkeletonBlock className="mb-6 h-24 w-full rounded-2xl" />
            <SkeletonBlock className="h-80 w-full rounded-2xl" />
          </div>
        ) : isSettings ? (
          <div className="mx-auto max-w-[1200px] space-y-6 px-6 py-6">
            <div className="space-y-1.5">
              <SkeletonBlock className="h-7 w-64" />
              <SkeletonBlock className="h-4 w-96" />
            </div>
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-5 w-40" />
                  <SkeletonBlock className="h-3.5 w-80" />
                </div>
                <SkeletonBlock className="h-9 w-36 rounded-lg" />
              </div>
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <SkeletonBlock key={i} className="h-11 w-full" />
                ))}
              </div>
            </section>
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <SkeletonBlock className="mb-4 h-5 w-48" />
              <div className="mb-5 flex flex-wrap gap-3">
                <SkeletonBlock className="h-9 w-36" />
                <SkeletonBlock className="h-9 w-36" />
                <SkeletonBlock className="h-9 w-40" />
                <SkeletonBlock className="h-9 w-24" />
              </div>
              <SettingsRoutingListSkeleton rows={4} />
            </section>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <SkeletonBlock className="h-72 w-full rounded-2xl" />
              <SkeletonBlock className="h-72 w-full rounded-2xl" />
            </div>
          </div>
        ) : (
          /* Default: Overview 8/4 grid */
          <div className="mx-auto max-w-[1440px] px-6 py-6">
            <div className="mb-6 flex items-center justify-between">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-7 w-32" />
                <SkeletonBlock className="h-4 w-48" />
              </div>
              <SkeletonBlock className="h-9 w-28 rounded-lg" />
            </div>
            <KpiStripSkeleton count={3} />
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="space-y-6 xl:col-span-8">
                <div className="rounded-2xl border border-[var(--border-hairline)] p-5">
                  <SkeletonBlock className="mb-4 h-5 w-56" />
                  <RevenueChartSkeleton />
                </div>
                <div className="rounded-2xl border border-[var(--border-hairline)] p-5">
                  <SkeletonBlock className="mb-4 h-5 w-32" />
                  <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <SkeletonBlock key={i} className="h-10 w-full" />
                    ))}
                  </div>
                </div>
              </div>
              <div className="space-y-6 xl:col-span-4">
                <div className="rounded-2xl border border-[var(--border-hairline)] p-5">
                  <SkeletonBlock className="mb-4 h-5 w-36" />
                  <PriorityQueueSkeleton rows={4} />
                </div>
                <div className="rounded-2xl border border-[var(--border-hairline)] p-5">
                  <SkeletonBlock className="mb-4 h-5 w-40" />
                  <LeaderboardSkeleton rows={4} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
