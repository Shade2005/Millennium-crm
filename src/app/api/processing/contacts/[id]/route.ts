import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  advisors,
  processingActivities,
  processingContacts,
  processingDocuments,
  processingTasks,
} from "@/db/schema";
import { requireOpsOrAdmin } from "@/lib/auth";
import { deleteProcessingFile } from "@/lib/supabase-storage";

const patchContactSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().optional(),
  applicationType: z.string().trim().optional(),
  country: z.string().trim().optional(),
  status: z
    .enum(["NEW", "IN_PROGRESS", "DOCS_PENDING", "SUBMITTED", "APPROVED", "CLOSED"])
    .optional(),
  notes: z.string().optional(),
  addNote: z.string().trim().min(1).optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const contactId = Number(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact id" }, { status: 400 });
  }

  const [contact] = await db
    .select()
    .from(processingContacts)
    .where(eq(processingContacts.id, contactId))
    .limit(1);

  if (!contact) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  if (auth.advisor.role === "ops" && contact.ownerAdvisorId !== auth.advisor.id) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const [documents, tasks, timeline] = await Promise.all([
    db
      .select({
        id: processingDocuments.id,
        contactId: processingDocuments.contactId,
        label: processingDocuments.label,
        status: processingDocuments.status,
        expiryDate: processingDocuments.expiryDate,
        fileName: processingDocuments.fileName,
        filePath: processingDocuments.filePath,
        fileSizeBytes: processingDocuments.fileSizeBytes,
        mimeType: processingDocuments.mimeType,
        uploadedByAdvisorId: processingDocuments.uploadedByAdvisorId,
        uploadedByName: advisors.name,
        createdAt: processingDocuments.createdAt,
        updatedAt: processingDocuments.updatedAt,
      })
      .from(processingDocuments)
      .leftJoin(advisors, eq(processingDocuments.uploadedByAdvisorId, advisors.id))
      .where(eq(processingDocuments.contactId, contactId))
      .orderBy(desc(processingDocuments.createdAt)),
    db
      .select({
        id: processingTasks.id,
        contactId: processingTasks.contactId,
        title: processingTasks.title,
        description: processingTasks.description,
        deadlineAt: processingTasks.deadlineAt,
        status: processingTasks.status,
        assignedToAdvisorId: processingTasks.assignedToAdvisorId,
        assignedToName: advisors.name,
        notifyEmails: processingTasks.notifyEmails,
        reminderSentAt: processingTasks.reminderSentAt,
        completedAt: processingTasks.completedAt,
        createdAt: processingTasks.createdAt,
      })
      .from(processingTasks)
      .leftJoin(advisors, eq(processingTasks.assignedToAdvisorId, advisors.id))
      .where(eq(processingTasks.contactId, contactId))
      .orderBy(asc(processingTasks.status), asc(processingTasks.deadlineAt)),
    db
      .select({
        id: processingActivities.id,
        contactId: processingActivities.contactId,
        advisorId: processingActivities.advisorId,
        advisorName: advisors.name,
        type: processingActivities.type,
        subject: processingActivities.subject,
        body: processingActivities.body,
        createdAt: processingActivities.createdAt,
      })
      .from(processingActivities)
      .leftJoin(advisors, eq(processingActivities.advisorId, advisors.id))
      .where(eq(processingActivities.contactId, contactId))
      .orderBy(desc(processingActivities.createdAt))
      .limit(100),
  ]);

  return NextResponse.json({
    contact,
    documents,
    tasks,
    activities: timeline,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const contactId = Number(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact id" }, { status: 400 });
  }

  const body = await req.json();
  const parsed = patchContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(processingContacts)
    .where(eq(processingContacts.id, contactId))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  if (auth.advisor.role === "ops" && existing.ownerAdvisorId !== auth.advisor.id) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const data = parsed.data;
  if (data.addNote) {
    await db.insert(processingActivities).values({
      contactId,
      advisorId: auth.advisor.id,
      type: "NOTE",
      subject: "",
      body: data.addNote,
    });
    await db
      .update(processingContacts)
      .set({ updatedAt: new Date() })
      .where(eq(processingContacts.id, contactId));
    return NextResponse.json({ ok: true });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (data.fullName !== undefined) updates.fullName = data.fullName;
  if (data.email !== undefined) updates.email = data.email.toLowerCase();
  if (data.phone !== undefined) updates.phone = data.phone;
  if (data.applicationType !== undefined) updates.applicationType = data.applicationType;
  if (data.country !== undefined) updates.country = data.country;
  if (data.status !== undefined) updates.status = data.status;
  if (data.notes !== undefined) updates.notes = data.notes;

  const [updated] = await db
    .update(processingContacts)
    .set(updates)
    .where(eq(processingContacts.id, contactId))
    .returning();

  if (data.status && data.status !== existing.status) {
    await db.insert(processingActivities).values({
      contactId,
      advisorId: auth.advisor.id,
      type: "SYSTEM",
      subject: "Status updated",
      body: `Status changed from ${existing.status.replace(/_/g, " ")} to ${data.status.replace(/_/g, " ")}.`,
    });
  }

  return NextResponse.json({ contact: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const contactId = Number(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact id" }, { status: 400 });
  }

  // Verify ownership for ops users before deleting
  const [existing] = await db
    .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
    .from(processingContacts)
    .where(eq(processingContacts.id, contactId))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  if (auth.advisor.role === "ops" && existing.ownerAdvisorId !== auth.advisor.id) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  // Delete any uploaded files from Supabase Storage before deleting contact
  const docs = await db
    .select({ filePath: processingDocuments.filePath })
    .from(processingDocuments)
    .where(eq(processingDocuments.contactId, contactId));

  for (const d of docs) {
    if (d.filePath) {
      await deleteProcessingFile(d.filePath);
    }
  }

  await db.delete(processingContacts).where(eq(processingContacts.id, contactId));
  return NextResponse.json({ ok: true });
}
