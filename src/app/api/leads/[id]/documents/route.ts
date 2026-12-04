import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, leadDocuments, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

const patchDocSchema = z.object({
  documentId: z.number().int().positive(),
  status: z.enum(["MISSING", "SUBMITTED", "VERIFIED"]).optional(),
  expiryDate: z.string().nullable().optional(),
  notes: z.string().optional(),
});

const addDocSchema = z.object({
  label: z.string().min(2),
  required: z.boolean().default(true),
});

async function assertLeadAccess(leadId: number, advisorId: number, isAdmin: boolean) {
  const [lead] = await db
    .select({ id: leads.id, assignedAdvisorId: leads.assignedAdvisorId })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!lead) return { status: 404 as const };
  if (!isAdmin && lead.assignedAdvisorId !== advisorId) return { status: 403 as const };
  return { status: 200 as const };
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
  const parsed = patchDocSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid document update" }, { status: 400 });
  }

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.expiryDate !== undefined) updates.expiryDate = parsed.data.expiryDate || null;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;

  const [updated] = await db
    .update(leadDocuments)
    .set(updates)
    .where(
      and(
        eq(leadDocuments.id, parsed.data.documentId),
        eq(leadDocuments.leadId, leadId)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  if (parsed.data.status) {
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "DOCUMENT",
      direction: "INTERNAL",
      body: `${updated.label} marked as ${parsed.data.status.toLowerCase()}.`,
    });
  }

  return NextResponse.json({ document: updated });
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
  const parsed = addDocSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid document payload" }, { status: 400 });
  }

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const [created] = await db
    .insert(leadDocuments)
    .values({
      leadId,
      label: parsed.data.label.trim(),
      required: parsed.data.required,
      status: "MISSING",
      notes: "",
    })
    .returning();

  return NextResponse.json({ document: created }, { status: 201 });
}
