"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

interface DateRangePickerProps {
  from: string; // YYYY-MM-DD or ""
  to: string; // YYYY-MM-DD or ""
  todayKey?: string; // YYYY-MM-DD
  onChange: (from: string, to: string) => void;
  ariaLabel?: string;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function makeKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

function parseKey(key: string): { year: number; month: number; day: number } | null {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function formatShortKey(key: string): string {
  const p = parseKey(key);
  if (!p) return "";
  const d = new Date(Date.UTC(p.year, p.month, p.day, 12, 0, 0));
  return d.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTriggerLabel(from: string, to: string): string {
  if (!from && !to) return "Select dates";
  if (from && (!to || from === to)) return formatShortKey(from);
  if (!from && to) return formatShortKey(to);
  const pf = parseKey(from);
  const pt = parseKey(to);
  if (pf && pt && pf.year === pt.year) {
    const df = new Date(Date.UTC(pf.year, pf.month, pf.day, 12, 0, 0));
    const dt = new Date(Date.UTC(pt.year, pt.month, pt.day, 12, 0, 0));
    const left = df.toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
    });
    const right = dt.toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    return `${left} – ${right}`;
  }
  return `${formatShortKey(from)} – ${formatShortKey(to)}`;
}

export function DateRangePicker({
  from,
  to,
  todayKey = "",
  onChange,
  ariaLabel = "Select date range",
}: DateRangePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const [viewYear, setViewYear] = useState<number>(2026);
  const [viewMonth, setViewMonth] = useState<number>(11);

  // Draft selection inside popover
  const [draftFrom, setDraftFrom] = useState<string>(from);
  const [draftTo, setDraftTo] = useState<string>(to);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [pickingEnd, setPickingEnd] = useState<boolean>(false);

  const syncViewToKey = (key: string) => {
    const p = parseKey(key);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  };

  useEffect(() => {
    const anchor = from || to || todayKey;
    if (anchor) syncViewToKey(anchor);
  }, [from, to, todayKey]);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = 304;
    const estH = 356;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estH && rect.top > estH;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
    setPopoverStyle({
      position: "fixed",
      left,
      top: openUp ? undefined : rect.bottom + 6,
      bottom: openUp ? window.innerHeight - rect.top + 6 : undefined,
      width: popW,
      zIndex: 95,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onReposition = () => updatePosition();
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleOpenToggle = () => {
    if (!open) {
      setDraftFrom(from);
      setDraftTo(to);
      setPickingEnd(false);
      setHoverKey(null);
      const anchor = from || to || todayKey;
      if (anchor) syncViewToKey(anchor);
    }
    setOpen((prev) => !prev);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    // Convert Sun(0)..Sat(6) to Mon(0)..Sun(6)
    const startOffset = (firstDayOfMonth.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: { key: string; day: number; inMonth: boolean }[] = [];

    // Leading days from previous month
    const prevMonthDays = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      cells.push({ key: makeKey(prevY, prevM, d), day: d, inMonth: false });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ key: makeKey(viewYear, viewMonth, d), day: d, inMonth: true });
    }

    // Trailing days to complete 6 rows (42 cells) or 5 rows (35 cells)
    const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      cells.push({ key: makeKey(nextY, nextM, nextDay), day: nextDay, inMonth: false });
      nextDay += 1;
    }

    return cells;
  }, [viewYear, viewMonth]);

  // Effective visual range (incorporating hover preview while picking end date)
  const [rangeStart, rangeEnd] = useMemo(() => {
    if (!draftFrom) return ["", ""];
    if (pickingEnd && hoverKey) {
      return hoverKey < draftFrom ? [hoverKey, draftFrom] : [draftFrom, hoverKey];
    }
    const end = draftTo || draftFrom;
    return end < draftFrom ? [end, draftFrom] : [draftFrom, end];
  }, [draftFrom, draftTo, pickingEnd, hoverKey]);

  const handleDayClick = (key: string) => {
    if (!pickingEnd) {
      setDraftFrom(key);
      setDraftTo(key);
      setPickingEnd(true);
    } else {
      const [start, end] = key < draftFrom ? [key, draftFrom] : [draftFrom, key];
      setDraftFrom(start);
      setDraftTo(end);
      setPickingEnd(false);
      onChange(start, end);
      setOpen(false);
    }
  };

  const hasRange = Boolean(from || to);

  return (
    <>
      <div className="inline-flex h-9 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[12.5px] transition-colors hover:border-[var(--border-strong)]">
        <button
          ref={triggerRef}
          type="button"
          onClick={handleOpenToggle}
          aria-label={ariaLabel}
          aria-expanded={open}
          className="inline-flex h-full items-center gap-2 px-3 text-[var(--text-primary)]"
        >
          <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.6} />
          <span className={`tabular-nums font-medium ${!hasRange ? "text-[var(--text-muted)]" : ""}`}>
            {formatTriggerLabel(from, to)}
          </span>
        </button>
        {hasRange && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("", "");
              setOpen(false);
            }}
            title="Clear date filter (All Time)"
            aria-label="Clear date range"
            className="mr-1 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            className="animate-card-in rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 shadow-xl"
          >
            {/* Month Header */}
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={prevMonth}
                aria-label="Previous month"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                {MONTHS[viewMonth]} {viewYear}
              </div>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="Next month"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-medium text-[var(--text-muted)]">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div
              className="grid grid-cols-7 gap-y-1 text-center"
              onMouseLeave={() => setHoverKey(null)}
            >
              {calendarCells.map((cell) => {
                const isStart = rangeStart === cell.key;
                const isEnd = rangeEnd === cell.key;
                const isSelected = isStart || isEnd;
                const isBetween =
                  Boolean(rangeStart && rangeEnd) &&
                  cell.key > rangeStart &&
                  cell.key < rangeEnd;
                const isToday = todayKey === cell.key;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => handleDayClick(cell.key)}
                    onMouseEnter={() => {
                      if (pickingEnd) setHoverKey(cell.key);
                    }}
                    className={`tabular-nums relative flex h-8 w-full items-center justify-center text-[12.5px] transition-colors ${
                      isSelected
                        ? "rounded-lg bg-[var(--bg-obsidian)] font-semibold text-white"
                        : isBetween
                        ? "bg-[var(--brand-blue-soft)] font-medium text-[var(--brand-blue)]"
                        : cell.inMonth
                        ? "rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        : "rounded-lg text-[var(--text-muted)]/45 hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {cell.day}
                    {isToday && !isSelected && (
                      <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[var(--brand-blue)]" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[12px]">
              <span className="text-[var(--text-muted)]">
                {pickingEnd ? "Click end date or Apply" : "Click start date"}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onChange("", "");
                    setOpen(false);
                  }}
                  className="rounded-lg px-2.5 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  All time
                </button>
                {draftFrom && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(rangeStart, rangeEnd || rangeStart);
                      setOpen(false);
                    }}
                    className="rounded-lg bg-[var(--bg-obsidian)] px-2.5 py-1 font-medium text-white hover:opacity-90"
                  >
                    Apply
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
