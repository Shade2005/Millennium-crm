import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { processingActivities, processingContacts, processingTasks } from "@/db/schema";
import { requireOpsOrAdmin } from "@/lib/auth";

const patchTaskSchema = z.object({
  title: z.string().trim().min(2).optional(),
  description: z.string().optional(),
  deadlineAt: z.string().optional(),
  status: z.enum(["PENDING", "COMPLETED"]).optional(),
  assignedToAdvisorId: z.number().int().positive().nullable().optional(),
  notifyEmails: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const taskId = Number(id);
  if (!taskId) {
    return NextResponse.json({ error: "Invalid task id" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(processingTasks)
    .where(eq(processingTasks.id, taskId))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (auth.advisor.role === "ops") {
    let ownsContact = false;
    if (existing.contactId) {
      const [c] = await db
        .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
        .from(processingContacts)
        .where(eq(processingContacts.id, existing.contactId))
        .limit(1);
      ownsContact = c?.ownerAdvisorId === auth.advisor.id;
    }
    if (
      !ownsContact &&
      existing.assignedToAdvisorId !== auth.advisor.id &&
      existing.createdByAdvisorId !== auth.advisor.id
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  const body = await req.json();
  const parsed = patchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid task update" }, { status: 400 });
  }

  const data = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (data.title !== undefined) updates.title = data.title;
  if (data.description !== undefined) updates.description = data.description;
  if (data.assignedToAdvisorId !== undefined) {
    updates.assignedToAdvisorId = data.assignedToAdvisorId;
  }
  if (data.notifyEmails !== undefined) updates.notifyEmails = data.notifyEmails.trim();

  if (data.deadlineAt !== undefined) {
    const nextDeadline = new Date(data.deadlineAt);
    if (Number.isNaN(nextDeadline.getTime())) {
      return NextResponse.json({ error: "Invalid deadline date" }, { status: 400 });
    }
    updates.deadlineAt = nextDeadline;
    // Reset reminderSentAt if deadline was moved so the new deadline gets emailed
    if (nextDeadline.getTime() !== existing.deadlineAt.getTime()) {
      updates.reminderSentAt = null;
    }
  }

  if (data.status !== undefined) {
    updates.status = data.status;
    updates.completedAt = data.status === "COMPLETED" ? new Date() : null;
  }

  const [updated] = await db
    .update(processingTasks)
    .set(updates)
    .where(eq(processingTasks.id, taskId))
    .returning();

  if (
    existing.contactId &&
    data.status === "COMPLETED" &&
    existing.status !== "COMPLETED"
  ) {
    await db.insert(processingActivities).values({
      contactId: existing.contactId,
      advisorId: auth.advisor.id,
      type: "TASK",
      subject: updated.title,
      body: `Completed task "${updated.title}".`,
    });
  }

  return NextResponse.json({ task: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const taskId = Number(id);
  if (!taskId) {
    return NextResponse.json({ error: "Invalid task id" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(processingTasks)
    .where(eq(processingTasks.id, taskId))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (auth.advisor.role === "ops") {
    let ownsContact = false;
    if (existing.contactId) {
      const [c] = await db
        .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
        .from(processingContacts)
        .where(eq(processingContacts.id, existing.contactId))
        .limit(1);
      ownsContact = c?.ownerAdvisorId === auth.advisor.id;
    }
    if (
      !ownsContact &&
      existing.assignedToAdvisorId !== auth.advisor.id &&
      existing.createdByAdvisorId !== auth.advisor.id
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  await db.delete(processingTasks).where(eq(processingTasks.id, taskId));
  return NextResponse.json({ ok: true });
}
