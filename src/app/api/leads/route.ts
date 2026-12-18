import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, advisors, leadDocuments, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import {
  createLeadWithDefaults,
  processDueAutoAssignments,
} from "@/lib/lead-service";
import {
  isSystemInternalActivity,
  sanitizeNotesForAdvisor,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const createLeadSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required (at least 2 characters)."),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => PHONE_REGEX.test(val.replace(/[\s\-()]/g, "")),
      "Enter a valid phone number with country code (e.g. +971504760038)."
    ),
  whatsapp: z.string().optional(),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || EMAIL_REGEX.test(val),
      "Enter a valid email address (e.g. name@domain.com)."
    )
    .optional(),
  service: z.enum(["STUDY", "WORK", "IMMIGRATION", "VISIT"]),
  stage: z.string().optional(),
  source: z
    .enum(["META_AD", "WHATSAPP", "IG_DM", "WALK_IN", "REFERRAL"])
    .default("WHATSAPP"),
  campaignName: z.string().optional(),
  corridor: z.string().optional(),
  language: z.string().optional(),
  assignedAdvisorId: z.number().int().positive().nullable().optional(),
  dealValueAed: z.number().int().min(0).optional(),
  retainerPaidAed: z.number().int().min(0).optional(),
  notes: z.string().optional(),
  nextFollowupAt: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";
  const sp = req.nextUrl.searchParams;
  const serviceFilter = sp.get("service") as ServiceKey | "ALL" | null;
  const advisorFilter = sp.get("advisorId");
  const sourceFilter = sp.get("source") as LeadSource | "ALL" | null;
  const search = (sp.get("search") || "").trim().toLowerCase();
  const slaFilter = sp.get("sla");
  const limitParam = Number(sp.get("limit") || 0);
  const rowLimit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 10000) : null;

  const listCols = {
    id: leads.id,
    fullName: leads.fullName,
    phone: leads.phone,
    whatsapp: leads.whatsapp,
    email: leads.email,
    service: leads.service,
    stage: leads.stage,
    source: leads.source,
    campaignId: leads.campaignId,
    campaignName: leads.campaignName,
    corridor: leads.corridor,
    language: leads.language,
    assignedAdvisorId: leads.assignedAdvisorId,
    dealValueAed: leads.dealValueAed,
    retainerPaidAed: leads.retainerPaidAed,
    firstContactedAt: leads.firstContactedAt,
    nextFollowupAt: leads.nextFollowupAt,
    autoAssignAt: leads.autoAssignAt,
    createdByAdvisorId: leads.createdByAdvisorId,
    createdAt: leads.createdAt,
    updatedAt: leads.updatedAt,
  };

  // Strict RBAC: fetch lean lead columns & advisors first (notes loaded on demand in drawer)
  const baseLeadQuery = isAdmin
    ? db
        .select(listCols)
        .from(leads)
        .where(eq(leads.approvalStatus, "APPROVED"))
        .orderBy(asc(leads.sortOrder), desc(leads.createdAt))
    : db
        .select(listCols)
        .from(leads)
        .where(
          and(
            eq(leads.approvalStatus, "APPROVED"),
            eq(leads.assignedAdvisorId, auth.advisor.id)
          )
        )
        .orderBy(asc(leads.sortOrder), desc(leads.createdAt));

  const [allLeads, allAdvisors] = await Promise.all([
    rowLimit ? baseLeadQuery.limit(rowLimit) : baseLeadQuery,
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        title: advisors.title,
        avatarColor: advisors.avatarColor,
      })
      .from(advisors),
  ]);

  const leadIds = allLeads.map((l) => l.id);
  const scopeFilter = !isAdmin && leadIds.length > 0 ? inArray(activities.leadId, leadIds) : undefined;
  const docScopeFilter = !isAdmin && leadIds.length > 0 ? inArray(leadDocuments.leadId, leadIds) : undefined;

  const [allDocs, actCounts, transferRows, latestHumanRows] =
    leadIds.length === 0
      ? [[], [], [], []]
      : await Promise.all([
          docScopeFilter
            ? db.select().from(leadDocuments).where(docScopeFilter)
            : db.select().from(leadDocuments),
          db
            .select({
              leadId: activities.leadId,
              count: sql<number>`count(*)::int`,
              latestAt: sql<Date>`max(${activities.createdAt})`,
            })
            .from(activities)
            .where(scopeFilter)
            .groupBy(activities.leadId),
          db
            .select({
              leadId: activities.leadId,
              body: activities.body,
              createdAt: activities.createdAt,
            })
            .from(activities)
            .where(
              scopeFilter
                ? and(scopeFilter, like(activities.body, "Lead transferred from %"))
                : like(activities.body, "Lead transferred from %")
            )
            .orderBy(desc(activities.createdAt)),
          db
            .select({
              leadId: activities.leadId,
              advisorId: activities.advisorId,
              createdAt: sql<Date>`max(${activities.createdAt})`,
            })
            .from(activities)
            .where(
              scopeFilter
                ? and(
                    scopeFilter,
                    sql`${activities.advisorId} IS NOT NULL`,
                    sql`${activities.body} NOT LIKE 'Lead transferred from %'`,
                    sql`${activities.body} NOT LIKE 'Lead assigned to %'`
                  )
                : and(
                    sql`${activities.advisorId} IS NOT NULL`,
                    sql`${activities.body} NOT LIKE 'Lead transferred from %'`,
                    sql`${activities.body} NOT LIKE 'Lead assigned to %'`
                  )
            )
            .groupBy(activities.leadId, activities.advisorId),
        ]);

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const docSummaryMap = new Map<
    number,
    { total: number; verified: number; missing: number; expiringSoon: boolean }
  >();

  const ninetyDaysMs = 90 * 24 * 3600 * 1000;
  const nowMs = Date.now();

  for (const doc of allDocs) {
    const cur = docSummaryMap.get(doc.leadId) ?? {
      total: 0,
      verified: 0,
      missing: 0,
      expiringSoon: false,
    };
    cur.total += 1;
    if (doc.status === "VERIFIED") cur.verified += 1;
    if (doc.status === "MISSING") cur.missing += 1;
    if (doc.expiryDate) {
      const exp = new Date(doc.expiryDate).getTime();
      if (!Number.isNaN(exp) && exp - nowMs <= ninetyDaysMs) {
        cur.expiringSoon = true;
      }
    }
    docSummaryMap.set(doc.leadId, cur);
  }

  const activityMetaMap = new Map<
    number,
    { count: number; latestBody: string; latestAt: string }
  >();
  for (const row of actCounts) {
    activityMetaMap.set(row.leadId, {
      count: row.count,
      latestBody: "",
      latestAt: row.latestAt ? new Date(row.latestAt).toISOString() : new Date().toISOString(),
    });
  }

  const transferEventMap = new Map<
    number,
    { fromName: string | null; atMs: number; atIso: string }
  >();
  for (const row of transferRows) {
    if (transferEventMap.has(row.leadId)) continue;
    const match = row.body.match(/^Lead transferred from (.+?) to /);
    if (match) {
      transferEventMap.set(row.leadId, {
        fromName: match[1],
        atMs: row.createdAt.getTime(),
        atIso: row.createdAt.toISOString(),
      });
    }
  }

  const latestHumanActMap = new Map<
    number,
    { advisorId: number | null; atMs: number }
  >();
  for (const row of latestHumanRows) {
    const ms = new Date(row.createdAt).getTime();
    const cur = latestHumanActMap.get(row.leadId);
    if (!cur || ms > cur.atMs) {
      latestHumanActMap.set(row.leadId, {
        advisorId: row.advisorId,
        atMs: ms,
      });
    }
  }

  const enriched = allLeads
    .map((l) => {
      const advisor = l.assignedAdvisorId
        ? advisorMap.get(l.assignedAdvisorId) ?? null
        : null;
      const docSummary = docSummaryMap.get(l.id) ?? {
        total: 0,
        verified: 0,
        missing: 0,
        expiringSoon: false,
      };
      const visibleNotes = "";
      const actMeta = activityMetaMap.get(l.id) ?? {
        count: 0,
        latestBody: "",
        latestAt: l.createdAt.toISOString(),
      };
      const ageMinutes = Math.floor(
        (nowMs - new Date(l.createdAt).getTime()) / 60000
      );
      const slaBreached = !l.firstContactedAt && ageMinutes > 15;
      const slaPending = !l.firstContactedAt && ageMinutes <= 15;

      const transfer = transferEventMap.get(l.id);
      const latestHuman = latestHumanActMap.get(l.id);
      const handoverPending = Boolean(
        transfer &&
          l.assignedAdvisorId &&
          l.stage !== "Enrolled / Closed" &&
          l.stage !== "Lost" &&
          (!latestHuman ||
            latestHuman.atMs < transfer.atMs ||
            latestHuman.advisorId !== l.assignedAdvisorId)
      );

      return {
        ...l,
        notes: visibleNotes,
        advisor,
        docSummary,
        activityCount: actMeta.count,
        latestMessage: actMeta.latestBody,
        latestActivityAt: actMeta.latestAt,
        slaBreached,
        slaPending,
        ageMinutes,
        handoverPending,
        transferredFrom: handoverPending ? transfer?.fromName ?? null : null,
        transferredAt: handoverPending ? transfer?.atIso ?? null : null,
        isManualUpload:
          l.createdByAdvisorId !== null || l.campaignName === "CSV Lead Import",
      };
    })
    .filter((l) => {
      if (serviceFilter && serviceFilter !== "ALL" && l.service !== serviceFilter) {
        return false;
      }
      if (isAdmin && advisorFilter && advisorFilter !== "ALL") {
        if (String(l.assignedAdvisorId) !== advisorFilter) return false;
      }
      if (sourceFilter && sourceFilter !== "ALL" && l.source !== sourceFilter) {
        return false;
      }
      if (slaFilter === "breach" && !l.slaBreached && !l.slaPending) {
        return false;
      }
      if (search) {
        const hay = [
          l.fullName,
          l.phone,
          l.corridor,
          l.campaignName,
          l.language,
          l.notes,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  return NextResponse.json({ leads: enriched });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please complete all required lead fields.", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // Leads added by Sales Advisors require Admin verification before appearing in CRM views
    const isSalesSubmission = auth.advisor.role !== "admin";
    const input = isSalesSubmission
      ? {
          ...parsed.data,
          assignedAdvisorId: auth.advisor.id,
          approvalStatus: "PENDING_APPROVAL" as const,
          createdByAdvisorId: auth.advisor.id,
        }
      : {
          ...parsed.data,
          approvalStatus: "APPROVED" as const,
          createdByAdvisorId: auth.advisor.id,
        };

    const created = await createLeadWithDefaults(input);
    if (created.isDuplicate) {
      return NextResponse.json(
        {
          error: `Duplicate lead: ${created.fullName} (${created.phone}) already exists in the CRM.`,
          duplicateId: created.id,
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { lead: created, pendingApproval: isSalesSubmission },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create lead error:", error);
    return NextResponse.json({ error: "Failed to create lead." }, { status: 500 });
  }
}
