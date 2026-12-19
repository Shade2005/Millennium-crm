import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  activities,
  advisors,
  leadDocuments,
  leadPaymentInstallments,
  leads,
} from "@/db/schema";
import { requireAdmin, requireAuth } from "@/lib/auth";
import {
  isClosedStage,
  isRetainerOrLater,
  isSystemInternalActivity,
  sanitizeNotesForAdvisor,
} from "@/lib/domain";

const patchLeadSchema = z.object({
  fullName: z.string().min(2).optional(),
  phone: z.string().min(5).optional(),
  whatsapp: z.string().min(5).optional(),
  email: z.string().optional(),
  stage: z.string().min(1).optional(),
  assignedAdvisorId: z.number().int().positive().nullable().optional(),
  dealValueAed: z.number().int().min(0).optional(),
  retainerPaidAed: z.number().int().min(0).optional(),
  nextFollowupAt: z.string().nullable().optional(),
  firstContactedAt: z.string().nullable().optional(),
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

  const [advisorRows, docs, timeline, paymentInstallments] = await Promise.all([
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
    db
      .select({
        id: leadPaymentInstallments.id,
        leadId: leadPaymentInstallments.leadId,
        installmentNumber: leadPaymentInstallments.installmentNumber,
        label: leadPaymentInstallments.label,
        amountAed: leadPaymentInstallments.amountAed,
        dueDate: leadPaymentInstallments.dueDate,
        status: leadPaymentInstallments.status,
        paidAt: leadPaymentInstallments.paidAt,
        paymentMode: leadPaymentInstallments.paymentMode,
        reference: leadPaymentInstallments.reference,
        markedByAdvisorId: leadPaymentInstallments.markedByAdvisorId,
        markedByName: advisors.name,
        createdAt: leadPaymentInstallments.createdAt,
        updatedAt: leadPaymentInstallments.updatedAt,
      })
      .from(leadPaymentInstallments)
      .leftJoin(advisors, eq(leadPaymentInstallments.markedByAdvisorId, advisors.id))
      .where(eq(leadPaymentInstallments.leadId, leadId))
      .orderBy(
        asc(leadPaymentInstallments.installmentNumber),
        asc(leadPaymentInstallments.id)
      ),
  ]);

  const advisor = advisorRows[0] ?? null;
  const isAdmin = auth.advisor.role === "admin";
  const visibleActivities = isAdmin
    ? timeline
    : timeline.filter((act) => !isSystemInternalActivity(act));
  const visibleLead = isAdmin
    ? { ...lead, advisor }
    : { ...lead, notes: sanitizeNotesForAdvisor(lead.notes), advisor };

  return NextResponse.json({
    lead: visibleLead,
    documents: docs,
    activities: visibleActivities,
    paymentInstallments,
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

  // Sales advisors cannot edit lead identity or contact details
  if (
    !isAdmin &&
    (data.fullName !== undefined ||
      data.phone !== undefined ||
      data.whatsapp !== undefined ||
      data.email !== undefined ||
      data.corridor !== undefined ||
      data.language !== undefined ||
      data.notes !== undefined)
  ) {
    return NextResponse.json(
      { error: "Only admins can edit lead name or contact details." },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (isAdmin && data.fullName !== undefined) updates.fullName = data.fullName.trim();
  if (isAdmin && data.phone !== undefined) {
    updates.phone = data.phone.trim();
    if (data.whatsapp === undefined) {
      updates.whatsapp = data.phone.trim();
    }
  }
  if (isAdmin && data.whatsapp !== undefined) updates.whatsapp = data.whatsapp.trim();
  if (isAdmin && data.email !== undefined) updates.email = data.email.trim();
  if (data.stage !== undefined) updates.stage = data.stage;
  // Only admins can reassign leads to another advisor (also cancels any pending 45s auto-assign timer)
  if (isAdmin && data.assignedAdvisorId !== undefined) {
    updates.assignedAdvisorId = data.assignedAdvisorId;
    updates.autoAssignAt = null;
  }
  if (data.dealValueAed !== undefined) updates.dealValueAed = data.dealValueAed;
  if (data.retainerPaidAed !== undefined) updates.retainerPaidAed = data.retainerPaidAed;
  if (isAdmin && data.notes !== undefined) updates.notes = data.notes;
  if (isAdmin && data.corridor !== undefined) updates.corridor = data.corridor;
  if (isAdmin && data.language !== undefined) updates.language = data.language;
  if (data.nextFollowupAt !== undefined) {
    updates.nextFollowupAt = data.nextFollowupAt ? new Date(data.nextFollowupAt) : null;
  }

  const effectiveStage = data.stage ?? existing.stage;
  const effectiveRetainer =
    data.retainerPaidAed !== undefined ? data.retainerPaidAed : existing.retainerPaidAed;

  if (
    data.stage !== undefined &&
    isRetainerOrLater(existing.service, data.stage) &&
    effectiveRetainer <= 0
  ) {
    return NextResponse.json(
      {
        error:
          "Enter Retainer collected (AED) before moving to Retainer Paid or later stages.",
      },
      { status: 400 }
    );
  }

  if (isClosedStage(effectiveStage)) {
    updates.nextFollowupAt = null;
  }
  if (data.firstContactedAt !== undefined) {
    updates.firstContactedAt = data.firstContactedAt
      ? new Date(data.firstContactedAt)
      : null;
  }

  const movingOutOfNew =
    data.stage !== undefined &&
    data.stage !== "New Lead" &&
    !existing.firstContactedAt &&
    data.firstContactedAt === undefined;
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

  if (
    isAdmin &&
    data.assignedAdvisorId !== undefined &&
    data.assignedAdvisorId !== existing.assignedAdvisorId
  ) {
    const [prevAdv, nextAdv] = await Promise.all([
      existing.assignedAdvisorId
        ? db
            .select({ name: advisors.name })
            .from(advisors)
            .where(eq(advisors.id, existing.assignedAdvisorId))
            .limit(1)
        : Promise.resolve([]),
      data.assignedAdvisorId
        ? db
            .select({ name: advisors.name })
            .from(advisors)
            .where(eq(advisors.id, data.assignedAdvisorId))
            .limit(1)
        : Promise.resolve([]),
    ]);
    const prevName = prevAdv[0]?.name || null;
    const nextName = nextAdv[0]?.name || "Unassigned";
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      direction: "INTERNAL",
      body: prevName
        ? `Lead transferred from ${prevName} to ${nextName} by ${auth.advisor.name}.`
        : `Lead assigned to ${nextName} by ${auth.advisor.name}.`,
    });
  }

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
