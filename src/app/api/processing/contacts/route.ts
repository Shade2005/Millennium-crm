import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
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
import { getProcessingStorageUsage } from "@/lib/supabase-storage";

const createContactSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required."),
  email: z.string().trim().email("Enter a valid email address."),
  phone: z.string().trim().optional().default(""),
  applicationType: z.string().trim().optional().default("OTHER"),
  country: z.string().trim().optional().default(""),
  status: z
    .enum(["NEW", "IN_PROGRESS", "DOCS_PENDING", "SUBMITTED", "APPROVED", "CLOSED"])
    .optional()
    .default("NEW"),
  notes: z.string().optional().default(""),
});

export async function GET(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const search = (sp.get("search") || "").trim();
  const statusFilter = (sp.get("status") || "ALL").trim();
  const sourceFilter = (sp.get("source") || "ALL").trim();
  const ownerParam = sp.get("ownerAdvisorId");

  const conditions = [];
  if (auth.advisor.role === "ops") {
    conditions.push(eq(processingContacts.ownerAdvisorId, auth.advisor.id));
  } else if (ownerParam && ownerParam !== "ALL") {
    const ownerId = Number(ownerParam);
    if (Number.isInteger(ownerId) && ownerId > 0) {
      conditions.push(eq(processingContacts.ownerAdvisorId, ownerId));
    }
  }
  if (statusFilter !== "ALL") {
    conditions.push(eq(processingContacts.status, statusFilter as never));
  }
  if (sourceFilter !== "ALL") {
    conditions.push(eq(processingContacts.source, sourceFilter as never));
  }
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(processingContacts.fullName, pattern),
        ilike(processingContacts.email, pattern),
        ilike(processingContacts.phone, pattern),
        ilike(processingContacts.country, pattern)
      )!
    );
  }

  const [contacts, storage, opsTeam] = await Promise.all([
    db
      .select()
      .from(processingContacts)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(processingContacts.updatedAt))
      .limit(200),
    getProcessingStorageUsage(),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        email: advisors.email,
        role: advisors.role,
        avatarColor: advisors.avatarColor,
        active: advisors.active,
      })
      .from(advisors)
      .where(eq(advisors.active, true))
      .orderBy(advisors.id),
  ]);

  const contactIds = contacts.map((c) => c.id);
  const docCountMap = new Map<number, { total: number; verified: number }>();
  const pendingTaskCountMap = new Map<number, number>();

  if (contactIds.length > 0) {
    const [docAgg, taskAgg] = await Promise.all([
      db
        .select({
          contactId: processingDocuments.contactId,
          total: sql<number>`count(*)::int`,
          verified: sql<number>`count(*) FILTER (WHERE ${processingDocuments.status} = 'VERIFIED')::int`,
        })
        .from(processingDocuments)
        .where(inArray(processingDocuments.contactId, contactIds))
        .groupBy(processingDocuments.contactId),
      db
        .select({
          contactId: processingTasks.contactId,
          pending: sql<number>`count(*)::int`,
        })
        .from(processingTasks)
        .where(
          and(
            inArray(processingTasks.contactId, contactIds),
            eq(processingTasks.status, "PENDING")
          )
        )
        .groupBy(processingTasks.contactId),
    ]);

    for (const d of docAgg) {
      docCountMap.set(d.contactId, { total: d.total, verified: d.verified });
    }
    for (const t of taskAgg) {
      if (t.contactId !== null) pendingTaskCountMap.set(t.contactId, t.pending);
    }
  }

  const enriched = contacts.map((c) => ({
    ...c,
    docCount: docCountMap.get(c.id)?.total ?? 0,
    verifiedDocCount: docCountMap.get(c.id)?.verified ?? 0,
    pendingTaskCount: pendingTaskCountMap.get(c.id) ?? 0,
  }));

  return NextResponse.json({
    contacts: enriched,
    storage,
    processingTeam: opsTeam.filter((a) => a.role === "ops" || a.role === "admin"),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = createContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid contact payload." },
      { status: 400 }
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const ownerAdvisorId = auth.advisor.id;
  const [existing] = await db
    .select({ id: processingContacts.id, fullName: processingContacts.fullName })
    .from(processingContacts)
    .where(
      and(
        eq(processingContacts.email, normalizedEmail),
        eq(processingContacts.ownerAdvisorId, ownerAdvisorId)
      )
    )
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { error: `Contact with email ${normalizedEmail} already exists (${existing.fullName}).` },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(processingContacts)
    .values({
      ownerAdvisorId,
      fullName: parsed.data.fullName,
      email: normalizedEmail,
      phone: parsed.data.phone,
      applicationType: parsed.data.applicationType,
      country: parsed.data.country,
      status: parsed.data.status,
      source: "MANUAL",
      notes: parsed.data.notes,
      createdByAdvisorId: auth.advisor.id,
    })
    .returning();

  await db.insert(processingActivities).values({
    contactId: created.id,
    advisorId: auth.advisor.id,
    type: "SYSTEM",
    subject: "Contact created",
    body: `Contact added by ${auth.advisor.name}.`,
  });

  return NextResponse.json({ contact: created }, { status: 201 });
}
