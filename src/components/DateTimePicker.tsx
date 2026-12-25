"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";

interface DateTimePickerProps {
  value: string | null;
  onChange: (value: string | null) => void;
  mode?: "datetime" | "date";
  placeholder?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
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

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseValue(value: string | null, mode: "datetime" | "date"): Date | null {
  if (!value) return null;
  if (mode === "date") {
    const parts = value.split("-").map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    }
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDisplay(d: Date | null, mode: "datetime" | "date"): string {
  if (!d) return "";
  const datePart = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  if (mode === "date") return datePart;
  const h24 = d.getHours();
  const meridiem = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${datePart} · ${pad2(h12)}:${pad2(d.getMinutes())} ${meridiem}`;
}

export function DateTimePicker({
  value,
  onChange,
  mode = "datetime",
  placeholder,
  size = "md",
  ariaLabel,
  disabled = false,
  className = "",
}: DateTimePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const parsed = useMemo(() => parseValue(value, mode), [value, mode]);

  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const [viewYear, setViewYear] = useState(() => (parsed ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parsed ?? new Date()).getMonth());
  const [draftDate, setDraftDate] = useState<Date>(() => parsed ?? new Date());
  const [hour12, setHour12] = useState<number>(() => {
    const h = (parsed ?? new Date()).getHours() % 12;
    return h === 0 ? 12 : h;
  });
  const [minute, setMinute] = useState<number>(() => {
    const m = (parsed ?? new Date()).getMinutes();
    return Math.round(m / 5) * 5 >= 60 ? 55 : Math.round(m / 5) * 5;
  });
  const [meridiem, setMeridiem] = useState<"AM" | "PM">(() =>
    (parsed ?? new Date()).getHours() >= 12 ? "PM" : "AM"
  );

  const syncDraftFromDate = (d: Date) => {
    setDraftDate(d);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    const h24 = d.getHours();
    setMeridiem(h24 >= 12 ? "PM" : "AM");
    setHour12(h24 % 12 === 0 ? 12 : h24 % 12);
    const roundedMin = Math.round(d.getMinutes() / 5) * 5;
    setMinute(roundedMin >= 60 ? 55 : roundedMin);
  };

  const updatePosition = (targetEl?: HTMLElement | null) => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = Math.min(mode === "datetime" ? 312 : 284, window.innerWidth - 16);
    const estH = mode === "datetime" ? 430 : 330;
    const margin = 8;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let left = rect.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - popW - margin));

    let offsetLeft = 0;
    let offsetTop = 0;
    const target = targetEl ?? portalTarget;
    if (target && target !== document.body) {
      const style = window.getComputedStyle(target);
      if (style.transform !== "none" || style.filter !== "none") {
        const targetRect = target.getBoundingClientRect();
        offsetLeft = targetRect.left;
        offsetTop = targetRect.top;
      }
    }

    const maxHeight = Math.max(240, window.innerHeight - margin * 2);
    const clampedH = Math.min(estH, maxHeight);

    // Prefer below if it fits; otherwise above if it fits; otherwise clamp inside viewport vertically
    let top: number;
    if (spaceBelow >= clampedH) {
      top = rect.bottom + 6;
    } else if (spaceAbove >= clampedH) {
      top = rect.top - clampedH - 6;
    } else {
      top = Math.max(margin, window.innerHeight - clampedH - margin);
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - clampedH - margin));

    setPopoverStyle({
      position: "fixed",
      top: top - offsetTop,
      left: left - offsetLeft,
      width: popW,
      maxHeight,
      overflowY: "auto",
      zIndex: 210,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const base = parsed ?? new Date();
    syncDraftFromDate(base);
    const dialogAncestor = triggerRef.current?.closest("dialog");
    const target = (dialogAncestor as HTMLElement) || document.body;
    setPortalTarget(target);
    updatePosition(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || popoverRef.current?.contains(t)) return;
      setOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    const handleReposition = () => updatePosition();
    window.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, portalTarget]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({
        date: new Date(viewYear, viewMonth - 1, prevMonthDays - i),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        date: new Date(viewYear, viewMonth, d),
        inMonth: true,
      });
    }
    while (cells.length < 42) {
      const nextDay = cells.length - (startOffset + daysInMonth) + 1;
      cells.push({
        date: new Date(viewYear, viewMonth + 1, nextDay),
        inMonth: false,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function commitDateTime(dateObj: Date, h12: number, min: number, mer: "AM" | "PM") {
    let h24 = h12 % 12;
    if (mer === "PM") h24 += 12;
    const combined = new Date(
      dateObj.getFullYear(),
      dateObj.getMonth(),
      dateObj.getDate(),
      h24,
      min,
      0,
      0
    );
    onChange(combined.toISOString());
    setOpen(false);
  }

  function applyPreset(preset: "1h" | "3h" | "tomorrow" | "3d" | "1w") {
    const now = new Date();
    let target = new Date(now);
    if (preset === "1h") {
      target = new Date(now.getTime() + 60 * 60 * 1000);
    } else if (preset === "3h") {
      target = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    } else if (preset === "tomorrow") {
      target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0);
    } else if (preset === "3d") {
      target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 10, 0, 0);
    } else {
      target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 10, 0, 0);
    }
    onChange(target.toISOString());
    setOpen(false);
  }

  const todayKey = toDateKey(new Date());
  const selectedKey = toDateKey(draftDate);
  const displayLabel = formatDisplay(parsed, mode);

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

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || (mode === "datetime" ? "Select date and time" : "Select date")}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-between gap-2 rounded-lg border text-left transition-colors focus-visible:outline-none ${
          disabled
            ? "cursor-not-allowed border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)] opacity-60"
            : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[var(--brand-blue)]/50 focus-visible:border-[var(--brand-blue)]"
        } ${
          size === "sm" ? "h-7 px-2 text-[12px]" : "h-9 w-full px-2.5 text-[13px]"
        } ${className}`}
      >
        <span className="inline-flex min-w-0 items-center gap-2 truncate">
          <Calendar
            className={`shrink-0 text-[var(--text-muted)] ${
              size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"
            }`}
            strokeWidth={1.6}
          />
          <span
            className={`tabular-nums truncate ${
              displayLabel
                ? "font-medium text-[var(--text-primary)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {displayLabel ||
              placeholder ||
              (mode === "datetime" ? "Schedule follow-up..." : "Set expiry date")}
          </span>
        </span>
        {displayLabel && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
              setOpen(false);
            }}
            className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </span>
        )}
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] shadow-2xl"
          >
            {/* Quick presets for follow-ups */}
            {mode === "datetime" && (
              <div className="mb-3 flex flex-wrap gap-1.5 border-b border-[var(--border-hairline)] pb-2.5">
                {(
                  [
                    { id: "1h", label: "In 1h" },
                    { id: "3h", label: "In 3h" },
                    { id: "tomorrow", label: "Tomorrow 10 AM" },
                    { id: "3d", label: "+3 days" },
                    { id: "1w", label: "+1 week" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-blue)]/40 hover:bg-[var(--brand-blue-soft)] hover:text-[var(--brand-blue)]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            {/* Month header */}
            <div className="mb-2 flex items-center justify-between px-1">
              <button
                type="button"
                onClick={prevMonth}
                aria-label="Previous month"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="Next month"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-[var(--text-muted)]">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {calendarDays.map((cell) => {
                const key = toDateKey(cell.date);
                const isSelected = key === selectedKey;
                const isToday = key === todayKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (mode === "date") {
                        onChange(key);
                        setOpen(false);
                      } else {
                        setDraftDate(cell.date);
                        setViewYear(cell.date.getFullYear());
                        setViewMonth(cell.date.getMonth());
                      }
                    }}
                    className={`tabular-nums flex h-8 w-full items-center justify-center rounded-lg text-[12px] transition-colors ${
                      isSelected
                        ? "bg-[var(--brand-blue)] font-semibold text-white"
                        : isToday
                        ? "bg-[var(--brand-blue-soft)] font-semibold text-[var(--brand-blue)] ring-1 ring-[var(--brand-blue)]/30"
                        : cell.inMonth
                        ? "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        : "text-[var(--text-muted)]/55 hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {cell.date.getDate()}
                  </button>
                );
              })}
            </div>

            {/* Time row (datetime mode only) */}
            {mode === "datetime" && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.6} />
                  Time
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Hour"
                    value={hour12}
                    onChange={(e) => setHour12(Number(e.target.value))}
                    className="tabular-nums h-7 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1.5 text-[12px] font-medium outline-none focus:border-[var(--brand-blue)]"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                      <option key={h} value={h}>
                        {pad2(h)}
                      </option>
                    ))}
                  </select>
                  <span className="text-[12px] text-[var(--text-muted)]">:</span>
                  <select
                    aria-label="Minute"
                    value={minute}
                    onChange={(e) => setMinute(Number(e.target.value))}
                    className="tabular-nums h-7 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1.5 text-[12px] font-medium outline-none focus:border-[var(--brand-blue)]"
                  >
                    {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                      <option key={m} value={m}>
                        {pad2(m)}
                      </option>
                    ))}
                  </select>
                  <div className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-0.5">
                    {(["AM", "PM"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMeridiem(m)}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
                          meridiem === m
                            ? "bg-[var(--brand-blue)] text-white"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                  className="rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    if (mode === "date") {
                      onChange(toDateKey(now));
                      setOpen(false);
                    } else {
                      syncDraftFromDate(now);
                    }
                  }}
                  className="rounded-md px-2 py-1 text-[12px] font-medium text-[var(--brand-blue)] hover:bg-[var(--brand-blue-soft)]"
                >
                  Today
                </button>
              </div>
              {mode === "datetime" && (
                <button
                  type="button"
                  onClick={() => commitDateTime(draftDate, hour12, minute, meridiem)}
                  className="rounded-lg bg-[var(--brand-blue)] px-3 py-1 text-[12px] font-medium text-white hover:bg-[var(--brand-blue-hover)]"
                >
                  Apply
                </button>
              )}
            </div>
          </div>,
          portalTarget
        )}
    </>
  );
}
