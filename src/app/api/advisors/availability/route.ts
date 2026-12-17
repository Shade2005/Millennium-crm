import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  getAutoAwaySchedule,
  getAwayAdvisorIds,
  saveAutoAwaySchedule,
  setAllAdvisorsOnDuty,
} from "@/lib/advisor-availability";

const availabilitySchema = z.object({
  action: z.enum(["mark_all_present", "mark_all_away"]).optional(),
  enabled: z.boolean().optional(),
  awayHour: z.number().int().min(0).max(23).optional(),
  awayMinute: z.number().int().min(0).max(59).optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const [awayIds, schedule] = await Promise.all([
    getAwayAdvisorIds(),
    getAutoAwaySchedule(),
  ]);

  return NextResponse.json({
    awayAdvisorIds: Array.from(awayIds),
    schedule,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = availabilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid availability update payload." },
        { status: 400 }
      );
    }

    const { action, enabled, awayHour, awayMinute } = parsed.data;
    let awayIds: Set<number> | null = null;

    if (action === "mark_all_present") {
      awayIds = await setAllAdvisorsOnDuty(true);
    } else if (action === "mark_all_away") {
      awayIds = await setAllAdvisorsOnDuty(false);
    }

    let schedule = await getAutoAwaySchedule();
    if (
      enabled !== undefined ||
      awayHour !== undefined ||
      awayMinute !== undefined
    ) {
      schedule = await saveAutoAwaySchedule({
        ...(enabled !== undefined ? { enabled } : {}),
        ...(awayHour !== undefined ? { awayHour } : {}),
        ...(awayMinute !== undefined ? { awayMinute } : {}),
      });
    }

    const finalAway = awayIds ?? (await getAwayAdvisorIds());
    return NextResponse.json({
      awayAdvisorIds: Array.from(finalAway),
      schedule,
    });
  } catch (error) {
    console.error("Availability update error:", error);
    return NextResponse.json(
      { error: "Failed to update advisor availability." },
      { status: 500 }
    );
  }
}
