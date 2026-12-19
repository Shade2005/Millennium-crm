import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  activities,
  advisors,
  leadPaymentInstallments,
  leads,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { formatAed } from "@/lib/domain";

const installmentInputSchema = z.object({
  label: z.string().trim().min(1).max(120),
  amountAed: z.number().int().min(0),
  dueDate: z.string().nullable().optional(),
  status: z.enum(["PENDING", "PAID"]).optional(),
  paymentMode: z.string().max(60).optional(),
  reference: z.string().max(120).optional(),
});

const createPlanSchema = z.object({
  totalAmountAed: z.number().int().min(1),
  splitCount: z.number().int().min(1).max(5),
  installments: z.array(installmentInputSchema).min(1).max(5).optional(),
});

const patchInstallmentSchema = z.object({
  installmentId: z.number().int().positive(),
  label: z.string().trim().min(1).max(120).optional(),
  amountAed: z.number().int().min(0).optional(),
  dueDate: z.string().nullable().optional(),
  status: z.enum(["PENDING", "PAID"]).optional(),
  paymentMode: z.string().max(60).optional(),
  reference: z.string().max(120).optional(),
});

async function assertLeadAccess(leadId: number, advisorId: number, isAdmin: boolean) {
  const [lead] = await db
    .select({
      id: leads.id,
      assignedAdvisorId: leads.assignedAdvisorId,
      retainerPaidAed: leads.retainerPaidAed,
      dealValueAed: leads.dealValueAed,
    })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!lead) return { status: 404 as const, lead: null };
  if (!isAdmin && lead.assignedAdvisorId !== advisorId) {
    return { status: 403 as const, lead: null };
  }
  return { status: 200 as const, lead };
}

async function syncLeadTotalsFromInstallments(leadId: number) {
  const rows = await db
    .select({
      amountAed: leadPaymentInstallments.amountAed,
      status: leadPaymentInstallments.status,
    })
    .from(leadPaymentInstallments)
    .where(eq(leadPaymentInstallments.leadId, leadId));

  let paidSum = 0;
  let pendingSum = 0;
  for (const r of rows) {
    if (r.status === "PAID") paidSum += r.amountAed;
    else pendingSum += r.amountAed;
  }

  await db
    .update(leads)
    .set({
      retainerPaidAed: paidSum,
      dealValueAed: pendingSum,
      updatedAt: new Date(),
    })
    .where(eq(leads.id, leadId));

  return { retainerPaidAed: paidSum, dealValueAed: pendingSum };
}

async function fetchInstallments(leadId: number) {
  return db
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
    .orderBy(asc(leadPaymentInstallments.installmentNumber), asc(leadPaymentInstallments.id));
}

function defaultOrdinalLabel(idx: number, total: number): string {
  if (total === 1) return "Full Payment";
  const ordinals = ["1st", "2nd", "3rd", "4th", "5th"];
  const prefix = ordinals[idx] || `${idx + 1}th`;
  if (idx === 0) return `${prefix} Installment (Retainer)`;
  if (idx === total - 1) return `${prefix} Installment (Final)`;
  return `${prefix} Installment`;
}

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

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const installments = await fetchInstallments(leadId);
  return NextResponse.json({ installments });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  const body = await req.json();
  const parsed = createPlanSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid payment plan payload" }, { status: 400 });
  }

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const { totalAmountAed, splitCount, installments: customItems } = parsed.data;

  if (customItems && customItems.length === splitCount) {
    const customSum = customItems.reduce((sum, item) => sum + item.amountAed, 0);
    if (customSum !== totalAmountAed) {
      return NextResponse.json(
        {
          error:
            customSum > totalAmountAed
              ? `Installment splits (${formatAed(customSum)}) cannot exceed the total package (${formatAed(totalAmountAed)}).`
              : `Installment splits (${formatAed(customSum)}) must add up to the total package (${formatAed(totalAmountAed)}).`,
        },
        { status: 400 }
      );
    }
  }

  // Preserve existing paidAt / markedByAdvisorId when updating an existing plan
  const previousRows = await db
    .select()
    .from(leadPaymentInstallments)
    .where(eq(leadPaymentInstallments.leadId, leadId))
    .orderBy(asc(leadPaymentInstallments.installmentNumber), asc(leadPaymentInstallments.id));

  const now = new Date();
  const newlyPaidLabels: string[] = [];

  // Build installment rows (either user-customized split or even split)
  const rowsToInsert =
    customItems && customItems.length === splitCount
      ? customItems.map((item, idx) => {
          const prev = previousRows[idx];
          const nextStatus = item.status === "PAID" ? ("PAID" as const) : ("PENDING" as const);
          const wasPaid = prev?.status === "PAID";
          if (nextStatus === "PAID" && !wasPaid) {
            const label = item.label.trim() || defaultOrdinalLabel(idx, splitCount);
            newlyPaidLabels.push(`${label} (${formatAed(item.amountAed)})`);
          }
          return {
            leadId,
            installmentNumber: idx + 1,
            label: item.label.trim() || defaultOrdinalLabel(idx, splitCount),
            amountAed: item.amountAed,
            dueDate: item.dueDate || null,
            status: nextStatus,
            paidAt: nextStatus === "PAID" ? prev?.paidAt ?? now : null,
            paymentMode: (item.paymentMode || "").trim(),
            reference: (item.reference || "").trim(),
            markedByAdvisorId:
              nextStatus === "PAID" ? prev?.markedByAdvisorId ?? auth.advisor.id : null,
          };
        })
      : (() => {
          const base = Math.floor(totalAmountAed / splitCount);
          const remainder = totalAmountAed - base * splitCount;
          return Array.from({ length: splitCount }, (_, idx) => ({
            leadId,
            installmentNumber: idx + 1,
            label: defaultOrdinalLabel(idx, splitCount),
            amountAed: idx === 0 ? base + remainder : base,
            dueDate: null,
            status: "PENDING" as const,
            paidAt: null,
            paymentMode: "",
            reference: "",
            markedByAdvisorId: null,
          }));
        })();

  // Replace existing plan cleanly
  await db
    .delete(leadPaymentInstallments)
    .where(eq(leadPaymentInstallments.leadId, leadId));

  await db.insert(leadPaymentInstallments).values(rowsToInsert);

  const totals = await syncLeadTotalsFromInstallments(leadId);
  const planTotal = rowsToInsert.reduce((s, r) => s + r.amountAed, 0);

  if (previousRows.length === 0) {
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      direction: "INTERNAL",
      body: `Created ${splitCount}-split payment plan totaling ${formatAed(planTotal)}.`,
    });
  }
  if (newlyPaidLabels.length > 0) {
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      direction: "INTERNAL",
      body: `Payment received: ${newlyPaidLabels.join(", ")}.`,
    });
  }

  const installments = await fetchInstallments(leadId);
  return NextResponse.json({ installments, totals }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  const body = await req.json();
  const parsed = patchInstallmentSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid installment update" }, { status: 400 });
  }

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const [existing] = await db
    .select()
    .from(leadPaymentInstallments)
    .where(
      and(
        eq(leadPaymentInstallments.id, parsed.data.installmentId),
        eq(leadPaymentInstallments.leadId, leadId)
      )
    )
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Installment not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.label !== undefined) updates.label = parsed.data.label;
  if (parsed.data.amountAed !== undefined) updates.amountAed = parsed.data.amountAed;
  if (parsed.data.dueDate !== undefined) updates.dueDate = parsed.data.dueDate || null;
  if (parsed.data.paymentMode !== undefined) updates.paymentMode = parsed.data.paymentMode;
  if (parsed.data.reference !== undefined) updates.reference = parsed.data.reference;

  if (parsed.data.status !== undefined) {
    updates.status = parsed.data.status;
    if (parsed.data.status === "PAID") {
      updates.paidAt = existing.paidAt ?? new Date();
      updates.markedByAdvisorId = auth.advisor.id;
    } else {
      updates.paidAt = null;
      updates.markedByAdvisorId = null;
    }
  }

  const [updated] = await db
    .update(leadPaymentInstallments)
    .set(updates)
    .where(eq(leadPaymentInstallments.id, existing.id))
    .returning();

  const totals = await syncLeadTotalsFromInstallments(leadId);

  if (parsed.data.status && parsed.data.status !== existing.status) {
    const modeNote = updated.paymentMode ? ` via ${updated.paymentMode}` : "";
    const refNote = updated.reference ? ` (Ref: ${updated.reference})` : "";
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      direction: "INTERNAL",
      body:
        parsed.data.status === "PAID"
          ? `Payment received: ${updated.label} (${formatAed(updated.amountAed)})${modeNote}${refNote}.`
          : `Payment reverted to Pending: ${updated.label} (${formatAed(updated.amountAed)}).`,
    });
  }

  const installments = await fetchInstallments(leadId);
  return NextResponse.json({ installments, totals });
}

export async function DELETE(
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

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  await db
    .delete(leadPaymentInstallments)
    .where(eq(leadPaymentInstallments.leadId, leadId));

  const totals = await syncLeadTotalsFromInstallments(leadId);
  return NextResponse.json({ ok: true, installments: [], totals });
}
