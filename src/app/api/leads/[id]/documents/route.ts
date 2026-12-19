import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, leadDocuments, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

const DOCUMENT_STATUS_ENUM = z.enum([
  "PENDING",
  "REQUESTED",
  "RECEIVED",
  "VERIFIED",
  "REJECTED",
  "MISSING",
  "SUBMITTED",
]);

const patchDocSchema = z.object({
  documentId: z.number().int().positive(),
  label: z.string().trim().min(1).max(160).optional(),
  required: z.boolean().optional(),
  status: DOCUMENT_STATUS_ENUM.optional(),
  expiryDate: z.string().nullable().optional(),
  notes: z.string().optional(),
});

const addDocSchema = z.object({
  label: z.string().trim().min(1).max(160),
  required: z.boolean().default(true),
  status: DOCUMENT_STATUS_ENUM.default("PENDING"),
  expiryDate: z.string().nullable().optional(),
});

const deleteDocSchema = z.object({
  documentId: z.number().int().positive(),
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
  if (parsed.data.label !== undefined) updates.label = parsed.data.label;
  if (parsed.data.required !== undefined) updates.required = parsed.data.required;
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
    const statusLabel =
      parsed.data.status === "REJECTED"
        ? "re-upload needed"
        : parsed.data.status.toLowerCase();
    await db.insert(activities).values({
      leadId,
      advisorId: auth.advisor.id,
      type: "DOCUMENT",
      direction: "INTERNAL",
      body: `${updated.label} marked as ${statusLabel}.`,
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
      label: parsed.data.label,
      required: parsed.data.required,
      status: parsed.data.status,
      expiryDate: parsed.data.expiryDate || null,
      notes: "",
    })
    .returning();

  await db.insert(activities).values({
    leadId,
    advisorId: auth.advisor.id,
    type: "DOCUMENT",
    direction: "INTERNAL",
    body: `Started tracking document "${created.label}".`,
  });

  return NextResponse.json({ document: created }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  const leadId = Number(id);
  const queryDocId = req.nextUrl.searchParams.get("documentId");
  let documentId = queryDocId ? Number(queryDocId) : NaN;

  if (!documentId || Number.isNaN(documentId)) {
    const body = await req.json().catch(() => ({}));
    const parsed = deleteDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid document id" }, { status: 400 });
    }
    documentId = parsed.data.documentId;
  }

  if (!leadId || !documentId) {
    return NextResponse.json({ error: "Invalid document id" }, { status: 400 });
  }

  const access = await assertLeadAccess(
    leadId,
    auth.advisor.id,
    auth.advisor.role === "admin"
  );
  if (access.status !== 200) {
    return NextResponse.json({ error: "Forbidden" }, { status: access.status });
  }

  const [deleted] = await db
    .delete(leadDocuments)
    .where(and(eq(leadDocuments.id, documentId), eq(leadDocuments.leadId, leadId)))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  await db.insert(activities).values({
    leadId,
    advisorId: auth.advisor.id,
    type: "DOCUMENT",
    direction: "INTERNAL",
    body: `Removed tracked document "${deleted.label}".`,
  });

  return NextResponse.json({ ok: true, id: deleted.id });
}
