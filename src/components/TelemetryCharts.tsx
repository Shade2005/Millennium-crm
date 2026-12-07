"use client";

import React from "react";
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
