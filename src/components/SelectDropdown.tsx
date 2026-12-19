"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  dotColor?: string;
}

interface SelectDropdownProps {
  id?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  size?: "xs" | "sm" | "md" | "lg";
  tone?: "default" | "subtle" | "ok" | "warn" | "danger";
  align?: "left" | "right";
  fullWidth?: boolean;
  className?: string;
  disabled?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<SelectDropdownProps["size"]>, string> = {
  xs: "h-7 rounded-md px-2 text-[12px] gap-1.5",
  sm: "h-8 rounded-lg px-2.5 text-[12px] gap-1.5",
  md: "h-9 rounded-lg px-2.5 text-[13px] gap-2",
  lg: "h-10 rounded-lg px-3 text-[14px] gap-2",
};

const TONE_CLASSES: Record<NonNullable<SelectDropdownProps["tone"]>, string> = {
  default:
    "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--bg-obsidian)]/45",
  subtle:
    "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
  ok: "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok)] hover:brightness-95",
  warn: "border-transparent bg-[var(--status-warn-bg)] text-[var(--status-warn)] hover:brightness-95",
  danger: "border-transparent bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:brightness-95",
};

export function SelectDropdown({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Select...",
  size = "md",
  tone = "default",
  align = "left",
  fullWidth = false,
  className = "",
  disabled = false,
}: SelectDropdownProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const selectedIdx = options.findIndex((o) => o.value === value);
  const selected = selectedIdx >= 0 ? options[selectedIdx] : null;

  const updatePosition = (targetEl?: HTMLElement | null) => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const minW = Math.max(rect.width, 168);
    const estHeight = Math.min(options.length * 36 + 12, 248);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estHeight + 12 && rect.top > estHeight + 12;

    let left = align === "right" ? rect.right - minW : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - minW - 8));

    // If portal target is a dialog with an active CSS transform/filter,
    // `position: fixed` is relative to that dialog's box instead of the viewport.
    let offsetLeft = 0;
    let offsetTop = 0;
    let containerHeight = window.innerHeight;
    const target = targetEl ?? portalTarget;
    if (target && target !== document.body) {
      const style = window.getComputedStyle(target);
      if (style.transform !== "none" || style.filter !== "none") {
        const targetRect = target.getBoundingClientRect();
        offsetLeft = targetRect.left;
        offsetTop = targetRect.top;
        containerHeight = targetRect.height;
      }
    }

    setMenuStyle({
      position: "fixed",
      top: openUp ? undefined : rect.bottom - offsetTop + 6,
      bottom: openUp ? containerHeight - (rect.top - offsetTop) + 6 : undefined,
      left: left - offsetLeft,
      minWidth: minW,
      maxWidth: Math.min(320, window.innerWidth - 16),
      zIndex: 200,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const dialogAncestor = triggerRef.current?.closest("dialog");
    const target = (dialogAncestor as HTMLElement) || document.body;
    setPortalTarget(target);
    updatePosition(target);
    setHighlightIdx(selectedIdx >= 0 ? selectedIdx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIdx((i) => (options.length ? (i + 1) % options.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIdx((i) =>
          options.length ? (i - 1 + options.length) % options.length : 0
        );
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const opt = options[highlightIdx];
        if (opt) {
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    }

    function handleViewportChange() {
      updatePosition();
    }

    window.addEventListener("mousedown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      window.removeEventListener("mousedown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, highlightIdx, options]);

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-between border font-medium outline-none transition-all duration-150 ease-out focus-visible:border-[var(--bg-obsidian)] focus-visible:ring-2 focus-visible:ring-[var(--bg-obsidian)]/10 disabled:cursor-not-allowed disabled:opacity-50 ${
          SIZE_CLASSES[size]
        } ${TONE_CLASSES[tone]} ${fullWidth ? "w-full" : ""} ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected?.dotColor && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-200 ease-out ${
            open ? "rotate-180" : ""
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            style={menuStyle}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in max-h-[248px] overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-1 text-[var(--text-primary)] shadow-xl"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors duration-100 ${
                    isSelected
                      ? "bg-[var(--bg-band)] font-medium text-[var(--text-primary)]"
                      : isHighlighted
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {opt.dotColor && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-[var(--bg-obsidian)]"
                      strokeWidth={2}
                    />
                  )}
                </button>
              );
            })}
          </div>,
          portalTarget
        )}
    </>
  );
}
