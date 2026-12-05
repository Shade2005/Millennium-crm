"use client";

import { useEffect, useState } from "react";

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
 * Ticks every 15s (low overhead, responsive enough for minute/second SLA urgency).
 */
export function useLiveClock(intervalMs = 15000): number {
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

export function getLiveSlaState(
  createdAt: string,
  firstContactedAt: string | null,
  nowMs: number,
  stage?: string
): LiveSlaState {
  if (nowMs === 0 || firstContactedAt || stage === "Lost") {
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
    const hours = Math.floor(elapsedMinutes / 60);
    const mins = elapsedMinutes % 60;
    const label =
      hours >= 24
        ? `${Math.floor(hours / 24)}d ${hours % 24}h over SLA`
        : hours > 0
        ? `${hours}h ${mins}m waiting`
        : `${elapsedMinutes}m waiting`;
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
