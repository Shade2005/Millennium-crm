import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, leadDocuments } from "@/db/schema";
import { getSessionAdvisor } from "@/lib/auth";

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

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const leadId = Number(id);
  const body = await req.json();
  const parsed = patchDocSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid document update" }, { status: 400 });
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
    const sessionAdvisor = await getSessionAdvisor();
    await db.insert(activities).values({
      leadId,
      advisorId: sessionAdvisor?.id ?? null,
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
  const { id } = await params;
  const leadId = Number(id);
  const body = await req.json();
  const parsed = addDocSchema.safeParse(body);
  if (!leadId || !parsed.success) {
    return NextResponse.json({ error: "Invalid document payload" }, { status: 400 });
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
