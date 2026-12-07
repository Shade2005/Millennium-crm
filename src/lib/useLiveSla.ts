"use client";

import { useEffect, useState } from "react";
import { isClosedStage } from "@/lib/domain";

const SLA_LIMIT_MS = 15 * 60 * 1000;
const SLA_WARN_MS = 10 * 60 * 1000;

export interface LiveSlaState {
  active: boolean;
  breached: boolean;
  warning: boolean;
  elapsedMinutes: number;
  label: string;
}

/**
 * Shared live clock for 15-minute SLA countdowns/escalation badges.
 * Ticks every 1s so active second-by-second SLA countdowns stay smooth.
 */
export function useLiveClock(intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return nowMs;
}

export function formatDurationCompact(ms: number): string {
  const totalMins = Math.max(0, Math.floor(ms / 60000));
  if (totalMins < 1) return "<1m";
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function getLiveSlaState(
  createdAt: string,
  firstContactedAt: string | null,
  nowMs: number,
  stage?: string
): LiveSlaState {
  if (nowMs === 0 || firstContactedAt || isClosedStage(stage)) {
    return {
      active: false,
      breached: false,
      warning: false,
      elapsedMinutes: 0,
      label: "",
    };
  }

  const createdMs = new Date(createdAt).getTime();
  const elapsedMs = Math.max(0, nowMs - createdMs);
  const elapsedMinutes = Math.floor(elapsedMs / 60000);

  if (elapsedMs > SLA_LIMIT_MS) {
    const duration = formatDurationCompact(elapsedMs);
    const label =
      elapsedMinutes >= 60 * 24
        ? `${duration} over SLA`
        : `${duration} waiting`;
    return {
      active: true,
      breached: true,
      warning: false,
      elapsedMinutes,
      label,
    };
  }

  const remainingMs = Math.max(0, SLA_LIMIT_MS - elapsedMs);
  const remMins = Math.floor(remainingMs / 60000);
  const remSecs = Math.floor((remainingMs % 60000) / 1000);
  const label =
    remMins > 0 ? `${remMins}m ${String(remSecs).padStart(2, "0")}s left` : `${remSecs}s left`;

  return {
    active: true,
    breached: false,
    warning: elapsedMs >= SLA_WARN_MS,
    elapsedMinutes,
    label,
  };
}
