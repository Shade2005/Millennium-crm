import { NextRequest, NextResponse } from "next/server";
import { inArray, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, advisors, leads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const bulkAssignSchema = z.object({
  leadIds: z.array(z.number().int().positive()).min(1).max(500),
  assignedAdvisorId: z.number().int().positive().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = bulkAssignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Select at least one lead and a valid advisor." },
        { status: 400 }
      );
    }

    const { leadIds, assignedAdvisorId } = parsed.data;
    let targetName = "Unassigned";
    if (assignedAdvisorId !== null) {
      const [adv] = await db
        .select({ id: advisors.id, name: advisors.name })
        .from(advisors)
        .where(eq(advisors.id, assignedAdvisorId))
        .limit(1);
      if (!adv) {
        return NextResponse.json({ error: "Advisor not found." }, { status: 404 });
      }
      targetName = adv.name;
    }

    const existingRows = await db
      .select({
        id: leads.id,
        assignedAdvisorId: leads.assignedAdvisorId,
      })
      .from(leads)
      .where(inArray(leads.id, leadIds));

    const prevAdvisorIds = Array.from(
      new Set(
        existingRows
          .map((r) => r.assignedAdvisorId)
          .filter((id): id is number => id !== null)
      )
    );
    const prevAdvisorMap = new Map<number, string>();
    if (prevAdvisorIds.length > 0) {
      const prevAdvs = await db
        .select({ id: advisors.id, name: advisors.name })
        .from(advisors)
        .where(inArray(advisors.id, prevAdvisorIds));
      for (const a of prevAdvs) prevAdvisorMap.set(a.id, a.name);
    }
    const prevByLeadId = new Map(
      existingRows.map((r) => [r.id, r.assignedAdvisorId])
    );

    const updated = await db
      .update(leads)
      .set({ assignedAdvisorId, autoAssignAt: null, updatedAt: new Date() })
      .where(inArray(leads.id, leadIds))
      .returning({ id: leads.id });

    if (updated.length > 0) {
      await db.insert(activities).values(
        updated.map((row) => {
          const prevId = prevByLeadId.get(row.id) ?? null;
          const prevName =
            prevId !== null && prevId !== assignedAdvisorId
              ? prevAdvisorMap.get(prevId) || null
              : null;
          return {
            leadId: row.id,
            advisorId: auth.advisor.id,
            type: "NOTE" as const,
            direction: "INTERNAL" as const,
            body: prevName
              ? `Lead transferred from ${prevName} to ${targetName} by ${auth.advisor.name}.`
              : `Lead assigned to ${targetName} by ${auth.advisor.name}.`,
          };
        })
      );
    }

    return NextResponse.json({
      updatedCount: updated.length,
      assignedAdvisorId,
      advisorName: targetName,
    });
  } catch (error) {
    console.error("Bulk assign error:", error);
    return NextResponse.json(
      { error: "Failed to assign leads." },
      { status: 500 }
    );
  }
}
