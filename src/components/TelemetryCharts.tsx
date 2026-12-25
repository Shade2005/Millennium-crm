"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Briefcase, CircleDollarSign } from "lucide-react";
import { formatAed } from "@/lib/domain";

interface WeeklyPoint {
  day: string;
  prior: number;
  current: number;
}

/**
 * Reference 1 signature grouped bar chart: diagonal-hatched stone bars (prior week)
 * paired with solid obsidian bars (current week).
 */
export function WeeklyLeadsChart({ data }: { data: WeeklyPoint[] }) {
  const maxVal = Math.max(10, ...data.flatMap((d) => [d.prior, d.current]));
  const chartHeight = 96;

  return (
    <div className="flex flex-col justify-between">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[14px] font-medium text-[var(--text-primary)]">
          New leads this week
        </span>
        <span className="text-[13px] text-[var(--text-muted)]">vs prior week</span>
      </div>

      <svg
        viewBox="0 0 280 124"
        className="h-[124px] w-full max-w-[300px]"
        role="img"
        aria-label="Weekly new leads comparison chart"
      >
        <defs>
          <pattern
            id="diagonalHatch"
            width="6"
            height="6"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="rgba(24, 24, 23, 0.28)"
              strokeWidth="2"
            />
          </pattern>
        </defs>

        {/* Subtle horizontal baseline & mid grid */}
        <line
          x1="24"
          y1={chartHeight}
          x2="274"
          y2={chartHeight}
          stroke="rgba(24, 24, 23, 0.12)"
          strokeWidth="1"
        />
        <line
          x1="24"
          y1={chartHeight / 2}
          x2="274"
          y2={chartHeight / 2}
          stroke="rgba(24, 24, 23, 0.06)"
          strokeDasharray="2 3"
          strokeWidth="1"
        />

        <text
          x="16"
          y="14"
          textAnchor="end"
          fontSize="11"
          fill="#7C7970"
          className="tabular-nums"
        >
          {maxVal}
        </text>
        <text
          x="16"
          y={chartHeight / 2 + 4}
          textAnchor="end"
          fontSize="11"
          fill="#7C7970"
          className="tabular-nums"
        >
          {Math.round(maxVal / 2)}
        </text>
        <text
          x="16"
          y={chartHeight + 3}
          textAnchor="end"
          fontSize="11"
          fill="#7C7970"
          className="tabular-nums"
        >
          0
        </text>

        {data.map((d, i) => {
          const groupX = 34 + i * 48;
          const priorH = Math.max(4, (d.prior / maxVal) * (chartHeight - 10));
          const currH = Math.max(4, (d.current / maxVal) * (chartHeight - 10));

          return (
            <g key={d.day}>
              <rect
                x={groupX}
                y={chartHeight - priorH}
                width="14"
                height={priorH}
                rx="3"
                fill="url(#diagonalHatch)"
              />
              <rect
                x={groupX + 18}
                y={chartHeight - currH}
                width="14"
                height={currH}
                rx="3"
                fill="#16449E"
              />
              <text
                x={groupX + 16}
                y="116"
                textAnchor="middle"
                fontSize="12"
                fill="#57554F"
              >
                {d.day}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Reference 1 signature semicircular radial-tick gauge.
 */
export function RadialTickGauge({
  percentage,
  label,
}: {
  percentage: number;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const totalTicks = 33;
  const activeTicks = Math.round((clamped / 100) * totalTicks);
  const cx = 120;
  const cy = 90;
  const innerR = 62;
  const outerR = 78;

  const ticks = Array.from({ length: totalTicks }, (_, i) => {
    const angleDeg = 180 - (i / (totalTicks - 1)) * 180;
    const rad = (angleDeg * Math.PI) / 180;
    const x1 = cx + innerR * Math.cos(rad);
    const y1 = cy - innerR * Math.sin(rad);
    const x2 = cx + outerR * Math.cos(rad);
    const y2 = cy - outerR * Math.sin(rad);
    const active = i < activeTicks;
    return { x1, y1, x2, y2, active, idx: i };
  });

  return (
    <div className="flex flex-col items-center justify-center">
      <svg
        viewBox="0 0 240 124"
        className="h-[124px] w-[240px]"
        role="img"
        aria-label={`${label}: ${clamped}%`}
      >
        {ticks.map((t) => (
          <line
            key={t.idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.active ? "#16449E" : "rgba(24, 24, 23, 0.16)"}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        ))}
        <text
          x={cx}
          y="78"
          textAnchor="middle"
          fontSize="28"
          fontWeight="600"
          fill="#181817"
          className="tabular-nums"
        >
          {clamped}%
        </text>
        <text
          x={cx}
          y="114"
          textAnchor="middle"
          fontSize="13"
          fill="#57554F"
        >
          {label}
        </text>
      </svg>
    </div>
  );
}

export interface PipelineTelemetryCardsProps {
  weeklyLeads: WeeklyPoint[];
  slaCompliancePct: number;
  slaOnTimeCount?: number;
  slaTotalCount?: number;
  activeCasesCount: number;
  activeWorkCount: number;
  intakeCount: number;
  reviewCount: number;
  lostCount?: number;
  newThisWeekCount?: number;
  retainersCollectedAed: number;
  pendingAed: number;
  retainerGoalAed?: number;
  activeCasesHref?: string;
  retainersHref?: string;
}

/**
 * 4-card top telemetry strip used on Pipeline & Overview:
 * 1. New leads this week (dual-bar chart + % delta pill)
 * 2. 15-min SLA compliance (radial tick gauge + target delta + on-time count)
 * 3. Active cases in view (3-segment progress bar + breakdown + weekly pill)
 * 4. Retainers collected (goal progress bar + pending amount)
 */
export function PipelineTelemetryCards({
  weeklyLeads,
  slaCompliancePct,
  slaOnTimeCount,
  slaTotalCount,
  activeCasesCount,
  activeWorkCount,
  intakeCount,
  reviewCount,
  lostCount = 0,
  newThisWeekCount,
  retainersCollectedAed,
  pendingAed,
  retainerGoalAed = 50000,
  activeCasesHref = "/pipeline",
  retainersHref = "/reports",
}: PipelineTelemetryCardsProps) {
  const maxVal = Math.max(10, ...weeklyLeads.flatMap((d) => [d.prior, d.current]));
  const chartHeight = 88;
  const priorSum = weeklyLeads.reduce((s, d) => s + d.prior, 0);
  const currentSum = weeklyLeads.reduce((s, d) => s + d.current, 0);
  const weekDeltaPct =
    priorSum > 0 ? Math.round(((currentSum - priorSum) / priorSum) * 100) : 0;

  const clampedSla = Math.max(0, Math.min(100, Math.round(slaCompliancePct)));
  const slaTarget = 90;
  const slaDelta = clampedSla - slaTarget;
  const totalTicks = 33;
  const activeTicks = Math.round((clampedSla / 100) * totalTicks);
  const cx = 115;
  const cy = 86;
  const innerR = 58;
  const outerR = 74;

  const ticks = Array.from({ length: totalTicks }, (_, i) => {
    const angleDeg = 180 - (i / (totalTicks - 1)) * 180;
    const rad = (angleDeg * Math.PI) / 180;
    const x1 = cx + innerR * Math.cos(rad);
    const y1 = cy - innerR * Math.sin(rad);
    const x2 = cx + outerR * Math.cos(rad);
    const y2 = cy - outerR * Math.sin(rad);
    const active = i < activeTicks;
    // Smooth royal-blue -> periwinkle gradient across active ticks
    const ratio = i / Math.max(1, totalTicks - 1);
    const stroke = active
      ? ratio < 0.35
        ? "#60A5FA"
        : ratio < 0.7
        ? "#3B82F6"
        : "#2563EB"
      : "#E2E8F0";
    return { x1, y1, x2, y2, stroke, idx: i };
  });

  const segTotal = Math.max(1, activeWorkCount + intakeCount + reviewCount + lostCount);
  const activePct = Math.round((activeWorkCount / segTotal) * 100);
  const intakePct = Math.round((intakeCount / segTotal) * 100);
  const reviewPct = Math.round((reviewCount / segTotal) * 100);
  const lostPct = Math.max(0, 100 - activePct - intakePct - reviewPct);

  const goalPct =
    retainerGoalAed > 0
      ? Math.min(100, Math.round((retainersCollectedAed / retainerGoalAed) * 100))
      : 0;
  const displayNewThisWeek = newThisWeekCount ?? currentSum;

  return (
    <div className="animate-fade-only grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[1.15fr_1.45fr_1fr_1fr]">
      {/* Card 1: New leads this week */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              New leads this week
            </h3>
            {priorSum > 0 && (
              <span
                className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  weekDeltaPct >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {weekDeltaPct >= 0 ? `+${weekDeltaPct}%` : `${weekDeltaPct}%`} vs prior week
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
            <span>Total leads</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                This week
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full border border-slate-400 bg-slate-100" />
                Prior week
              </span>
            </div>
          </div>
        </div>

        <svg
          viewBox="0 0 280 114"
          className="mt-2 h-[112px] w-full"
          role="img"
          aria-label="Weekly new leads comparison chart"
        >
          <defs>
            <pattern
              id="diagonalHatchLight"
              width="5"
              height="5"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="5"
                stroke="#CBD5E1"
                strokeWidth="1.8"
              />
            </pattern>
          </defs>

          <line
            x1="24"
            y1={chartHeight}
            x2="274"
            y2={chartHeight}
            stroke="#E2E8F0"
            strokeWidth="1"
          />
          <line
            x1="24"
            y1={chartHeight / 2}
            x2="274"
            y2={chartHeight / 2}
            stroke="#F1F5F9"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line
            x1="24"
            y1={10}
            x2="274"
            y2={10}
            stroke="#F1F5F9"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          <text x="16" y="13" textAnchor="end" fontSize="10.5" fill="#94A3B8" className="tabular-nums">
            {maxVal}
          </text>
          <text
            x="16"
            y={chartHeight / 2 + 3}
            textAnchor="end"
            fontSize="10.5"
            fill="#94A3B8"
            className="tabular-nums"
          >
            {Math.round(maxVal / 2)}
          </text>
          <text
            x="16"
            y={chartHeight + 3}
            textAnchor="end"
            fontSize="10.5"
            fill="#94A3B8"
            className="tabular-nums"
          >
            0
          </text>

          {weeklyLeads.map((d, i) => {
            const groupX = 34 + i * 48;
            const priorH = Math.max(4, (d.prior / maxVal) * (chartHeight - 10));
            const currH = Math.max(4, (d.current / maxVal) * (chartHeight - 10));

            return (
              <g key={d.day}>
                <rect
                  x={groupX}
                  y={chartHeight - priorH}
                  width="14"
                  height={priorH}
                  rx="3.5"
                  fill="url(#diagonalHatchLight)"
                  stroke="#CBD5E1"
                  strokeWidth="0.9"
                />
                <rect
                  x={groupX + 18}
                  y={chartHeight - currH}
                  width="14"
                  height={currH}
                  rx="3.5"
                  fill="#2563EB"
                />
                <text
                  x={groupX + 16}
                  y="106"
                  textAnchor="middle"
                  fontSize="11.5"
                  fill="#64748B"
                >
                  {d.day}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Card 2: 15-min SLA compliance */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              15-min SLA compliance
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
              <span>Target: {slaTarget}%</span>
              <span>·</span>
              <span
                className={`tabular-nums font-medium ${
                  slaDelta >= 0 ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {slaDelta >= 0 ? `+${slaDelta}%` : `${slaDelta}%`} vs target
              </span>
            </div>
          </div>
        </div>

        <div className="mt-1 flex flex-col items-center justify-center">
          <svg
            viewBox="0 0 230 100"
            className="h-[96px] w-[220px]"
            role="img"
            aria-label={`15-min SLA compliance: ${clampedSla}%`}
          >
            {ticks.map((t) => (
              <line
                key={t.idx}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.stroke}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            ))}
            <text
              x={cx}
              y="66"
              textAnchor="middle"
              fontSize="26"
              fontWeight="700"
              fill="#0F172A"
              className="tabular-nums"
            >
              {clampedSla}%
            </text>
            <g transform={`translate(${cx - 24}, 74)`}>
              <rect
                width="48"
                height="18"
                rx="9"
                fill={slaDelta >= 0 ? "#DCFCE7" : "#FFE4E6"}
              />
              <text
                x="24"
                y="12.5"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill={slaDelta >= 0 ? "#15803D" : "#BE123C"}
                className="tabular-nums"
              >
                {slaDelta >= 0 ? `+${slaDelta}%` : `${slaDelta}%`}
              </text>
            </g>
          </svg>
          <div className="mt-0.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            {slaTotalCount !== undefined && slaOnTimeCount !== undefined
              ? `${slaOnTimeCount} of ${slaTotalCount} responses on time`
              : `${clampedSla}% responded within 15 mins`}
          </div>
        </div>
      </div>

      {/* Card 3: Active cases in view */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Active Cases
            </div>
            <Link
              href={activeCasesHref}
              className="mt-0.5 inline-flex items-center gap-1 text-[14.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--brand-blue)]"
            >
              <span>Active cases in view</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.8} />
            </Link>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[#2563EB]">
            <Briefcase className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>

        <div className="my-2 tabular-nums text-[30px] font-bold leading-none tracking-[-0.02em] text-[var(--text-primary)]">
          {activeCasesCount.toLocaleString()}
        </div>

        <div className="space-y-2">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 gap-0.5">
            {activePct > 0 && (
              <div className="h-full bg-[#2563EB]" style={{ width: `${activePct}%` }} />
            )}
            {intakePct > 0 && (
              <div className="h-full bg-[#93C5FD]" style={{ width: `${intakePct}%` }} />
            )}
            {reviewPct > 0 && (
              <div className="h-full bg-[#F59E0B]" style={{ width: `${reviewPct}%` }} />
            )}
            {lostPct > 0 && (
              <div className="h-full bg-[#F43F5E]" style={{ width: `${lostPct}%` }} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[var(--text-secondary)] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
              {activeWorkCount} In Progress
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#93C5FD]" />
              {intakeCount} New
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
              {reviewCount} Paid
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#F43F5E]" />
              {lostCount} Lost
            </span>
          </div>
          <div>
            <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
              +{displayNewThisWeek} new this week
            </span>
          </div>
        </div>
      </div>

      {/* Card 4: Retainers collected */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Retainers Collected
            </div>
            <Link
              href={retainersHref}
              className="mt-0.5 inline-flex items-center gap-1 text-[14.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--brand-blue)]"
            >
              <span>Retainers collected</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.8} />
            </Link>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <CircleDollarSign className="h-4.5 w-4.5" strokeWidth={1.8} />
          </span>
        </div>

        <div className="my-2 tabular-nums text-[30px] font-bold leading-none tracking-[-0.02em] text-[var(--text-primary)]">
          {formatAed(retainersCollectedAed)}
        </div>

        <div className="space-y-2">
          <div className="text-[12px] text-[var(--text-muted)] tabular-nums">
            Goal: {formatAed(retainerGoalAed)} ({goalPct}% achieved)
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>
          <div className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span>Pending: {formatAed(pendingAed)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ServiceBreakdownRow {
  key: string;
  label: string;
  shortLabel: string;
  leadCount: number;
  paidCount: number;
  revenueAed: number;
  pendingAed?: number;
  spendAed: number;
}

/**
 * Horizontal comparison chart:
 * - Admin view (`showSpend = true`): Retainer revenue vs Meta ad spend
 * - Sales Advisor view (`showSpend = false`): Collected vs Pending / To be paid later (zero ad spend)
 */
export function RevenueSpendChart({
  data,
  showSpend = true,
}: {
  data: ServiceBreakdownRow[];
  showSpend?: boolean;
}) {
  const maxVal = Math.max(
    1000,
    ...data.flatMap((d) => [
      d.revenueAed,
      showSpend ? d.spendAed : d.pendingAed ?? 0,
    ])
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-[13px] text-[var(--text-muted)]">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[var(--brand-blue)]" />
            {showSpend ? "Retainer revenue" : "Collected"}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-xs ${
                showSpend ? "bg-[var(--brand-red)]" : "bg-[var(--border-strong)]"
              }`}
            />
            {showSpend ? "Meta ad spend" : "Pending / To be paid later"}
          </span>
        </div>
        <span>Values in AED</span>
      </div>

      <div className="space-y-3.5">
        {data.map((row) => {
          const secondaryVal = showSpend ? row.spendAed : row.pendingAed ?? 0;
          const revPct = Math.max(2, (row.revenueAed / maxVal) * 100);
          const secPct = Math.max(2, (secondaryVal / maxVal) * 100);

          return (
            <div key={row.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="font-medium text-[var(--text-primary)]">
                  {row.label}
                  <span className="ml-2 font-normal text-[var(--text-muted)] tabular-nums">
                    {row.leadCount} leads · {row.paidCount} paid
                  </span>
                </span>
                <span className="tabular-nums font-medium text-[var(--text-primary)]">
                  {formatAed(row.revenueAed)}
                </span>
              </div>

              <div className="space-y-1">
                <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-sm bg-[var(--brand-blue)] transition-[width] duration-300"
                    style={{ width: `${revPct}%` }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-sm transition-[width] duration-300 ${
                        showSpend
                          ? "bg-[var(--brand-red)]/85"
                          : "bg-[var(--text-muted)]/60"
                      }`}
                      style={{ width: `${secPct}%` }}
                    />
                  </div>
                  <span className="w-20 text-right text-[12px] text-[var(--text-muted)] tabular-nums">
                    {formatAed(secondaryVal)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
