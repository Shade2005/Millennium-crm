import { eq } from "drizzle-orm";
import { db } from "@/db";
import { crmSettings } from "@/db/schema";

const ADVISOR_AWAY_KEY = "advisor_away_ids";

interface AdvisorAwayConfig {
  awayAdvisorIds: number[];
}

export async function getAwayAdvisorIds(): Promise<Set<number>> {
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

export async function setAdvisorOnDuty(
  advisorId: number,
  onDuty: boolean
): Promise<Set<number>> {
  const away = await getAwayAdvisorIds();
  if (onDuty) {
    away.delete(advisorId);
  } else {
    away.add(advisorId);
  }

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

  return away;
}
