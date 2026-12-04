import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, advisors, leadDocuments, leads } from "@/db/schema";
import { requireAdmin, requireAuth } from "@/lib/auth";

const patchLeadSchema = z.object({
  stage: z.string().min(1).optional(),
  assignedAdvisorId: z.number().int().positive().nullable().optional(),
  dealValueAed: z.number().int().min(0).optional(),
  retainerPaidAed: z.number().int().min(0).optional(),
  nextFollowupAt: z.string().nullable().optional(),
  notes: z.string().optional(),
  corridor: z.string().optional(),
  language: z.string().optional(),
  markContacted: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  if (!leadId) {
    return NextResponse.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  if (auth.advisor.role !== "admin" && lead.assignedAdvisorId !== auth.advisor.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [advisorRows, docs, timeline] = await Promise.all([
    lead.assignedAdvisorId
      ? db
          .select({
            id: advisors.id,
            name: advisors.name,
            title: advisors.title,
            avatarColor: advisors.avatarColor,
          })
          .from(advisors)
          .where(eq(advisors.id, lead.assignedAdvisorId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(leadDocuments)
      .where(eq(leadDocuments.leadId, leadId))
      .orderBy(leadDocuments.id),
    db
      .select({
        id: activities.id,
        leadId: activities.leadId,
        advisorId: activities.advisorId,
        advisorName: advisors.name,
        type: activities.type,
        direction: activities.direction,
        body: activities.body,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .leftJoin(advisors, eq(activities.advisorId, advisors.id))
      .where(eq(activities.leadId, leadId))
      .orderBy(desc(activities.createdAt)),
  ]);

  const advisor = advisorRows[0] ?? null;

  return NextResponse.json({
    lead: { ...lead, advisor },
    documents: docs,
    activities: timeline,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  if (!leadId) {
    return NextResponse.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const [existing] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const isAdmin = auth.advisor.role === "admin";
  if (!isAdmin && existing.assignedAdvisorId !== auth.advisor.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = patchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const data = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (data.stage !== undefined) updates.stage = data.stage;
  // Only admins can reassign leads to another advisor
  if (isAdmin && data.assignedAdvisorId !== undefined) {
    updates.assignedAdvisorId = data.assignedAdvisorId;
  }
  if (data.dealValueAed !== undefined) updates.dealValueAed = data.dealValueAed;
  if (data.retainerPaidAed !== undefined) updates.retainerPaidAed = data.retainerPaidAed;
  if (data.notes !== undefined) updates.notes = data.notes;
  if (data.corridor !== undefined) updates.corridor = data.corridor;
  if (data.language !== undefined) updates.language = data.language;
  if (data.nextFollowupAt !== undefined) {
    updates.nextFollowupAt = data.nextFollowupAt ? new Date(data.nextFollowupAt) : null;
  }

  const movingOutOfNew =
    data.stage !== undefined && data.stage !== "New Lead" && !existing.firstContactedAt;
  if (data.markContacted || movingOutOfNew) {
    if (!existing.firstContactedAt) {
      updates.firstContactedAt = new Date();
    }
    if (existing.stage === "New Lead" && data.stage === undefined) {
      updates.stage = "Contacted";
    }
  }

  const [updated] = await db
    .update(leads)
    .set(updates)
    .where(eq(leads.id, leadId))
    .returning();

  if (data.stage && data.stage !== existing.stage) {
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "STAGE_CHANGE",
      direction: "INTERNAL",
      body: `Moved stage from ${existing.stage} to ${data.stage}.`,
    });
  } else if (data.markContacted && !existing.firstContactedAt) {
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "CALL",
      direction: "OUTBOUND",
      body: "Marked as contacted (15-minute SLA logged).",
    });
  }

  return NextResponse.json({ lead: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  if (!leadId) {
    return NextResponse.json({ error: "Invalid lead id" }, { status: 400 });
  }
  await db.delete(leads).where(eq(leads.id, leadId));
  return NextResponse.json({ ok: true });
}
