import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, advisors, leads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const actionSchema = z.object({
  leadId: z.number().int().positive(),
  action: z.enum(["APPROVE", "REJECT"]),
  assignedAdvisorId: z.number().int().positive().nullable().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const [pendingRows, allAdvisors] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(eq(leads.approvalStatus, "PENDING_APPROVAL"))
      .orderBy(desc(leads.createdAt)),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        title: advisors.title,
        avatarColor: advisors.avatarColor,
      })
      .from(advisors),
  ]);

  const advMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const pendingLeads = pendingRows.map((l) => ({
    ...l,
    submittedBy: l.createdByAdvisorId
      ? advMap.get(l.createdByAdvisorId) ?? null
      : l.assignedAdvisorId
      ? advMap.get(l.assignedAdvisorId) ?? null
      : null,
  }));

  return NextResponse.json({ pendingLeads });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid approval action." }, { status: 400 });
    }

    const { leadId, action, assignedAdvisorId } = parsed.data;
    const [existing] = await db
      .select()
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);

    if (!existing || existing.approvalStatus !== "PENDING_APPROVAL") {
      return NextResponse.json(
        { error: "Pending lead not found." },
        { status: 404 }
      );
    }

    if (action === "REJECT") {
      await db.delete(leads).where(eq(leads.id, leadId));
      return NextResponse.json({ ok: true, action: "REJECT", id: leadId });
    }

    const nextAdvisorId =
      assignedAdvisorId !== undefined
        ? assignedAdvisorId
        : existing.assignedAdvisorId;

    const [approved] = await db
      .update(leads)
      .set({
        approvalStatus: "APPROVED",
        assignedAdvisorId: nextAdvisorId,
        autoAssignAt: null,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, leadId))
      .returning();

    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      direction: "INTERNAL",
      body: `Lead verified & approved by ${auth.advisor.name}.`,
    });

    return NextResponse.json({ ok: true, action: "APPROVE", lead: approved });
  } catch (error) {
    console.error("Pending lead approval error:", error);
    return NextResponse.json(
      { error: "Failed to process lead verification." },
      { status: 500 }
    );
  }
}
