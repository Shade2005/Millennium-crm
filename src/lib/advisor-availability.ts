import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { advisors, crmSettings } from "@/db/schema";

const ADVISOR_AWAY_KEY = "advisor_away_ids";
const AUTO_AWAY_SCHEDULE_KEY = "auto_away_schedule";

interface AdvisorAwayConfig {
  awayAdvisorIds: number[];
}

export interface AutoAwayScheduleConfig {
  enabled: boolean;
  awayHour: number;
  awayMinute: number;
  timezone: string;
  lastAutoAwayShiftDate: string | null;
}

const DEFAULT_SCHEDULE: AutoAwayScheduleConfig = {
  enabled: true,
  awayHour: 18, // 6:00 PM
  awayMinute: 0,
  timezone: "Asia/Dubai",
  lastAutoAwayShiftDate: null,
};

function getDubaiDateTimeParts(now = new Date()): {
  dateStr: string;
  yesterdayStr: string;
  hour: number;
  minute: number;
} {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value])
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour === "24" ? "0" : parts.hour);
  const minute = Number(parts.minute);
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const y = new Date(Date.UTC(year, month - 1, day - 1));
  const yesterdayStr = y.toISOString().slice(0, 10);
  return { dateStr, yesterdayStr, hour, minute };
}

async function saveAwaySet(away: Set<number>): Promise<void> {
  const clean: AdvisorAwayConfig = {
    awayAdvisorIds: Array.from(away).sort((a, b) => a - b),
  };
  await db
    .insert(crmSettings)
    .values({
      key: ADVISOR_AWAY_KEY,
      value: clean as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: crmSettings.key,
      set: {
        value: clean as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });
}

export async function getAutoAwaySchedule(): Promise<AutoAwayScheduleConfig> {
  try {
    const [row] = await db
      .select()
      .from(crmSettings)
      .where(eq(crmSettings.key, AUTO_AWAY_SCHEDULE_KEY))
      .limit(1);

    if (!row || !row.value) return DEFAULT_SCHEDULE;
    const val = row.value as Partial<AutoAwayScheduleConfig>;
    return {
      enabled: val.enabled !== undefined ? Boolean(val.enabled) : true,
      awayHour:
        typeof val.awayHour === "number" && val.awayHour >= 0 && val.awayHour <= 23
          ? val.awayHour
          : 18,
      awayMinute:
        typeof val.awayMinute === "number" && val.awayMinute >= 0 && val.awayMinute <= 59
          ? val.awayMinute
          : 0,
      timezone: "Asia/Dubai",
      lastAutoAwayShiftDate:
        typeof val.lastAutoAwayShiftDate === "string"
          ? val.lastAutoAwayShiftDate
          : null,
    };
  } catch {
    return DEFAULT_SCHEDULE;
  }
}

export async function saveAutoAwaySchedule(
  patch: Partial<Pick<AutoAwayScheduleConfig, "enabled" | "awayHour" | "awayMinute" | "lastAutoAwayShiftDate">>
): Promise<AutoAwayScheduleConfig> {
  const current = await getAutoAwaySchedule();
  const next: AutoAwayScheduleConfig = {
    ...current,
    ...patch,
    timezone: "Asia/Dubai",
  };

  await db
    .insert(crmSettings)
    .values({
      key: AUTO_AWAY_SCHEDULE_KEY,
      value: next as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: crmSettings.key,
      set: {
        value: next as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });

  return next;
}

async function readRawAwayAdvisorIds(): Promise<Set<number>> {
  try {
    const [row] = await db
      .select()
      .from(crmSettings)
      .where(eq(crmSettings.key, ADVISOR_AWAY_KEY))
      .limit(1);

    if (!row || !row.value) return new Set();

    const val = row.value as Partial<AdvisorAwayConfig>;
    if (!Array.isArray(val.awayAdvisorIds)) return new Set();

    return new Set(
      val.awayAdvisorIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    );
  } catch {
    return new Set();
  }
}

/**
 * Returns currently away advisor IDs, automatically marking all sales advisors
 * Away once per evening shift starting at the configured cutoff (default 6:00 PM Dubai).
 */
export async function getAwayAdvisorIds(): Promise<Set<number>> {
  try {
    const schedule = await getAutoAwaySchedule();
    if (schedule.enabled) {
      const { dateStr, yesterdayStr, hour, minute } = getDubaiDateTimeParts();
      const nowMins = hour * 60 + minute;
      const cutoffMins = schedule.awayHour * 60 + schedule.awayMinute;
      // After-hours window: from cutoff (e.g. 18:00) through 09:59 the next morning
      const inAfterHours = nowMins >= cutoffMins || hour < 10;
      const shiftDate = hour < 10 ? yesterdayStr : dateStr;

      if (inAfterHours && schedule.lastAutoAwayShiftDate !== shiftDate) {
        const salesRows = await db
          .select({ id: advisors.id })
          .from(advisors)
          .where(and(eq(advisors.active, true), ne(advisors.role, "admin")));
        const allIds = new Set(salesRows.map((r) => r.id));
        await Promise.all([
          saveAwaySet(allIds),
          saveAutoAwaySchedule({ lastAutoAwayShiftDate: shiftDate }),
        ]);
        return allIds;
      }
    }
  } catch {
    // Fall back to stored away IDs if schedule check fails
  }

  return readRawAwayAdvisorIds();
}

export async function setAdvisorOnDuty(
  advisorId: number,
  onDuty: boolean
): Promise<Set<number>> {
  const away = await readRawAwayAdvisorIds();
  if (onDuty) {
    away.delete(advisorId);
  } else {
    away.add(advisorId);
  }
  await saveAwaySet(away);
  return away;
}

export async function setAllAdvisorsOnDuty(onDuty: boolean): Promise<Set<number>> {
  if (onDuty) {
    const empty = new Set<number>();
    await saveAwaySet(empty);
    return empty;
  }

  const salesRows = await db
    .select({ id: advisors.id })
    .from(advisors)
    .where(and(eq(advisors.active, true), ne(advisors.role, "admin")));
  const allIds = new Set(salesRows.map((r) => r.id));
  await saveAwaySet(allIds);
  return allIds;
}

export async function hasAnyPresentSalesAdvisor(): Promise<boolean> {
  const [salesRows, awayIds] = await Promise.all([
    db
      .select({ id: advisors.id })
      .from(advisors)
      .where(and(eq(advisors.active, true), ne(advisors.role, "admin"))),
    getAwayAdvisorIds(),
  ]);
  return salesRows.some((r) => !awayIds.has(r.id));
}
