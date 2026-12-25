import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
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
  contactEmail: z.string().trim().optional().default(""),
  contactName: z.string().trim().optional().default(""),
  assignedToAdvisorId: z.number().int().positive().nullable().optional(),
  notifyEmails: z.string().optional().default(""),
});

function deriveNameFromEmail(email: string): string {
  const local = email.split("@")[0] || "Contact";
  return local
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export async function GET(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const statusFilter = (req.nextUrl.searchParams.get("status") || "ALL").trim();

  // Processing tasks are intentionally synced/shared across both processing@ and processofficer@ (and admins)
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

  let linkedContactId: number | null = parsed.data.contactId ?? null;
  let autoCreatedContact: { id: number; fullName: string; email: string } | null = null;

  // If no contactId was chosen but an email was entered, look it up or auto-create it
  const rawEmail = (parsed.data.contactEmail || "").trim().toLowerCase();
  if (!linkedContactId && rawEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return NextResponse.json(
        { error: "Enter a valid email address to create a new contact." },
        { status: 400 }
      );
    }

    const [ownExisting] = await db
      .select({ id: processingContacts.id })
      .from(processingContacts)
      .where(
        and(
          eq(processingContacts.ownerAdvisorId, auth.advisor.id),
          eq(processingContacts.email, rawEmail)
        )
      )
      .limit(1);

    if (ownExisting) {
      linkedContactId = ownExisting.id;
    } else {
      const fullName =
        parsed.data.contactName.trim() || deriveNameFromEmail(rawEmail);
      const [createdContact] = await db
        .insert(processingContacts)
        .values({
          ownerAdvisorId: auth.advisor.id,
          fullName,
          email: rawEmail,
          source: "MANUAL",
          status: "NEW",
          createdByAdvisorId: auth.advisor.id,
        })
        .returning({
          id: processingContacts.id,
          fullName: processingContacts.fullName,
          email: processingContacts.email,
        });

      linkedContactId = createdContact.id;
      autoCreatedContact = createdContact;

      await db.insert(processingActivities).values({
        contactId: createdContact.id,
        advisorId: auth.advisor.id,
        type: "SYSTEM",
        subject: "Contact created",
        body: `Auto-created when scheduling task "${parsed.data.title}" (${auth.advisor.name}).`,
      });
    }
  }

  const [created] = await db
    .insert(processingTasks)
    .values({
      title: parsed.data.title,
      description: parsed.data.description,
      deadlineAt: deadlineDate,
      contactId: linkedContactId,
      // Default to null ("Both Processing Team") so tasks are shared & notify both by default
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

  return NextResponse.json(
    { task: created, createdContact: autoCreatedContact },
    { status: 201 }
  );
}
