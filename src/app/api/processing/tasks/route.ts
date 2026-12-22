import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  advisors,
  processingActivities,
  processingContacts,
  processingTasks,
} from "@/db/schema";
import { requireOpsOrAdmin } from "@/lib/auth";

const createTaskSchema = z.object({
  title: z.string().trim().min(2, "Task title is required."),
  description: z.string().optional().default(""),
  deadlineAt: z.string().min(1, "Deadline date and time is required."),
  contactId: z.number().int().positive().nullable().optional(),
  assignedToAdvisorId: z.number().int().positive().nullable().optional(),
  notifyEmails: z.string().optional().default(""),
});

export async function GET(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const statusFilter = (req.nextUrl.searchParams.get("status") || "ALL").trim();

  const rows = await db
    .select({
      id: processingTasks.id,
      contactId: processingTasks.contactId,
      contactName: processingContacts.fullName,
      contactEmail: processingContacts.email,
      title: processingTasks.title,
      description: processingTasks.description,
      deadlineAt: processingTasks.deadlineAt,
      status: processingTasks.status,
      assignedToAdvisorId: processingTasks.assignedToAdvisorId,
      assignedToName: advisors.name,
      assignedToColor: advisors.avatarColor,
      notifyEmails: processingTasks.notifyEmails,
      reminderSentAt: processingTasks.reminderSentAt,
      completedAt: processingTasks.completedAt,
      createdAt: processingTasks.createdAt,
    })
    .from(processingTasks)
    .leftJoin(
      processingContacts,
      eq(processingTasks.contactId, processingContacts.id)
    )
    .leftJoin(advisors, eq(processingTasks.assignedToAdvisorId, advisors.id))
    .where(
      statusFilter === "PENDING" || statusFilter === "COMPLETED"
        ? eq(processingTasks.status, statusFilter)
        : undefined
    )
    .orderBy(asc(processingTasks.status), asc(processingTasks.deadlineAt))
    .limit(300);

  return NextResponse.json({ tasks: rows });
}

export async function POST(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid task payload." },
      { status: 400 }
    );
  }

  const deadlineDate = new Date(parsed.data.deadlineAt);
  if (Number.isNaN(deadlineDate.getTime())) {
    return NextResponse.json({ error: "Invalid deadline date." }, { status: 400 });
  }

  const [created] = await db
    .insert(processingTasks)
    .values({
      title: parsed.data.title,
      description: parsed.data.description,
      deadlineAt: deadlineDate,
      contactId: parsed.data.contactId ?? null,
      assignedToAdvisorId: parsed.data.assignedToAdvisorId ?? null,
      notifyEmails: parsed.data.notifyEmails.trim(),
      status: "PENDING",
      createdByAdvisorId: auth.advisor.id,
    })
    .returning();

  if (created.contactId) {
    await db.insert(processingActivities).values({
      contactId: created.contactId,
      advisorId: auth.advisor.id,
      type: "TASK",
      subject: created.title,
      body: `Scheduled task "${created.title}" (due ${deadlineDate.toLocaleString("en-GB", {
        timeZone: "Asia/Dubai",
        day: "2-digit",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })}).`,
    });
  }

  return NextResponse.json({ task: created }, { status: 201 });
}
