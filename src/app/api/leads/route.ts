import { NextRequest, NextResponse } from "next/server";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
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

function getDubaiStartOfTodayUtc(): Date {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = fmt.format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 4 * 3600_000);
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";
  const sp = req.nextUrl.searchParams;
  const serviceFilter = sp.get("service") as ServiceKey | "ALL" | null;
  const stageFilter = sp.get("stage");
  const advisorFilter = sp.get("advisorId");
  const originFilter = sp.get("origin"); // "ALL" | "META" | "MANUAL_CSV"
  const unassignedTab = sp.get("unassignedTab"); // legacy fallback: "ALL" | "META" | "MANUAL_CSV"
  const timeFilter = sp.get("timeFilter"); // "ALL" | "TODAY" | "24H" | "7D"
  const quickFilter = sp.get("quick"); // "ALL" | "HANDOVER" | "UNTOUCHED" | "MISSING_DOCS" | "RETAINER_PAID"
  const sortParam = sp.get("sort"); // "NEWEST" | "QUEUE"
  const sourceFilter = sp.get("source") as LeadSource | "ALL" | null;
  const search = (sp.get("search") || "").trim();
  const slaFilter = sp.get("sla");
  const includeAssignSummary = sp.get("includeAssignSummary") === "1";
  const includePipelineSummary = sp.get("includePipelineSummary") === "1";
  const limitParam = Number(sp.get("limit") || 0);
  const offsetParam = Number(sp.get("offset") || 0);
  const rowLimit =
    Number.isInteger(limitParam) && limitParam > 0
      ? Math.min(limitParam, 2000)
      : null;
  const rowOffset =
    Number.isInteger(offsetParam) && offsetParam > 0 ? offsetParam : 0;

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

  // Build base RBAC condition
  const rbacConditions: SQL[] = [eq(leads.approvalStatus, "APPROVED")];
  if (!isAdmin) {
    rbacConditions.push(eq(leads.assignedAdvisorId, auth.advisor.id));
  }

  // Non-advisor filters (used for both assign card counts and final list)
  const nonAdvisorConditions: SQL[] = [...rbacConditions];
  if (serviceFilter && serviceFilter !== "ALL") {
    nonAdvisorConditions.push(eq(leads.service, serviceFilter));
  }
  if (stageFilter && stageFilter !== "ALL") {
    nonAdvisorConditions.push(eq(leads.stage, stageFilter));
  }
  if (sourceFilter && sourceFilter !== "ALL") {
    nonAdvisorConditions.push(eq(leads.source, sourceFilter));
  }
  if (timeFilter === "TODAY") {
    nonAdvisorConditions.push(gte(leads.createdAt, getDubaiStartOfTodayUtc()));
  } else if (timeFilter === "24H") {
    nonAdvisorConditions.push(gte(leads.createdAt, new Date(Date.now() - 24 * 3600_000)));
  } else if (timeFilter === "7D") {
    nonAdvisorConditions.push(gte(leads.createdAt, new Date(Date.now() - 7 * 24 * 3600_000)));
  }
  if (slaFilter === "breach") {
    nonAdvisorConditions.push(isNull(leads.firstContactedAt));
  }
  if (quickFilter === "UNTOUCHED") {
    nonAdvisorConditions.push(
      isNull(leads.firstContactedAt),
      ne(leads.stage, "Lost"),
      ne(leads.stage, "Enrolled / Closed")
    );
  } else if (quickFilter === "RETAINER_PAID") {
    nonAdvisorConditions.push(
      or(
        gt(leads.retainerPaidAed, 0),
        inArray(leads.stage, [
          "Retainer Paid",
          "Docs & Application",
          "Processing / Filed",
          "Enrolled / Closed",
        ])
      )!
    );
  }
  if (search) {
    const pattern = `%${search}%`;
    nonAdvisorConditions.push(
      or(
        ilike(leads.fullName, pattern),
        ilike(leads.phone, pattern),
        ilike(leads.corridor, pattern),
        ilike(leads.campaignName, pattern),
        ilike(leads.language, pattern)
      )!
    );
  }

  // Full list conditions (including originFilter, advisorFilter & legacy unassignedTab)
  const fullConditions: SQL[] = [...nonAdvisorConditions];
  const effectiveOrigin =
    originFilter === "META" || originFilter === "MANUAL_CSV" ? originFilter : null;

  if (effectiveOrigin === "META") {
    fullConditions.push(
      isNull(leads.createdByAdvisorId),
      ne(leads.campaignName, "CSV Lead Import")
    );
  } else if (effectiveOrigin === "MANUAL_CSV") {
    fullConditions.push(
      or(
        isNotNull(leads.createdByAdvisorId),
        eq(leads.campaignName, "CSV Lead Import")
      )!
    );
  }

  if (isAdmin && advisorFilter && advisorFilter !== "ALL") {
    if (advisorFilter === "UNASSIGNED") {
      fullConditions.push(isNull(leads.assignedAdvisorId));
      if (!effectiveOrigin) {
        if (unassignedTab === "META") {
          fullConditions.push(
            isNull(leads.createdByAdvisorId),
            ne(leads.campaignName, "CSV Lead Import")
          );
        } else if (unassignedTab === "MANUAL_CSV") {
          fullConditions.push(
            or(
              isNotNull(leads.createdByAdvisorId),
              eq(leads.campaignName, "CSV Lead Import")
            )!
          );
        }
      }
    } else {
      const advIdNum = Number(advisorFilter);
      if (Number.isInteger(advIdNum) && advIdNum > 0) {
        fullConditions.push(eq(leads.assignedAdvisorId, advIdNum));
      }
    }
  }

  const orderByCols =
    sortParam === "NEWEST"
      ? [desc(leads.createdAt), desc(leads.id)]
      : [asc(leads.sortOrder), desc(leads.createdAt)];

  const whereFull = and(...fullConditions);
  const whereNonAdv = and(...nonAdvisorConditions);
  const whereRbac = and(...rbacConditions);

  const leadsQueryBase = db
    .select(listCols)
    .from(leads)
    .where(whereFull)
    .orderBy(...orderByCols);

  const dubaiTodayStart = getDubaiStartOfTodayUtc();

  const [
    allLeads,
    [totalMatchRow],
    allAdvisors,
    assignFilteredRows,
    assignAllRows,
    pipelineStageRows,
    pipelineServiceRows,
  ] = await Promise.all([
    rowLimit
      ? leadsQueryBase.limit(rowLimit).offset(rowOffset)
      : leadsQueryBase,
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(whereFull),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        title: advisors.title,
        avatarColor: advisors.avatarColor,
      })
      .from(advisors),
    includeAssignSummary
      ? db
          .select({
            assignedAdvisorId: leads.assignedAdvisorId,
            totalCount: sql<number>`count(*)::int`,
            manualCount: sql<number>`count(*) FILTER (WHERE ${leads.createdByAdvisorId} IS NOT NULL OR ${leads.campaignName} = 'CSV Lead Import')::int`,
          })
          .from(leads)
          .where(whereNonAdv)
          .groupBy(leads.assignedAdvisorId)
      : Promise.resolve([]),
    includeAssignSummary
      ? db
          .select({
            assignedAdvisorId: leads.assignedAdvisorId,
            totalCount: sql<number>`count(*)::int`,
            manualCount: sql<number>`count(*) FILTER (WHERE ${leads.createdByAdvisorId} IS NOT NULL OR ${leads.campaignName} = 'CSV Lead Import')::int`,
            todayCount: sql<number>`count(*) FILTER (WHERE ${leads.createdAt} >= ${dubaiTodayStart})::int`,
            todayManualCount: sql<number>`count(*) FILTER (WHERE ${leads.createdAt} >= ${dubaiTodayStart} AND (${leads.createdByAdvisorId} IS NOT NULL OR ${leads.campaignName} = 'CSV Lead Import'))::int`,
            manualAutoEligibleCount: sql<number>`count(*) FILTER (WHERE ${leads.assignedAdvisorId} IS NULL AND ${leads.autoAssignAt} IS NULL AND ${leads.createdByAdvisorId} IS NULL)::int`,
          })
          .from(leads)
          .where(whereRbac)
          .groupBy(leads.assignedAdvisorId)
      : Promise.resolve([]),
    includePipelineSummary
      ? db
          .select({
            stage: leads.stage,
            untouched: sql<number>`count(*) FILTER (WHERE ${leads.firstContactedAt} IS NULL AND ${leads.stage} NOT IN ('Lost', 'Enrolled / Closed'))::int`,
            retainerPaid: sql<number>`count(*) FILTER (WHERE ${leads.retainerPaidAed} > 0 OR ${leads.stage} IN ('Retainer Paid', 'Docs & Application', 'Processing / Filed', 'Enrolled / Closed'))::int`,
            count: sql<number>`count(*)::int`,
          })
          .from(leads)
          .where(whereFull)
          .groupBy(leads.stage)
      : Promise.resolve([]),
    includePipelineSummary
      ? db
          .select({
            service: leads.service,
            count: sql<number>`count(*)::int`,
          })
          .from(leads)
          .where(whereRbac)
          .groupBy(leads.service)
      : Promise.resolve([]),
  ]);

  const leadIds = allLeads.map((l) => l.id);
  const scopeFilter = leadIds.length > 0 ? inArray(activities.leadId, leadIds) : undefined;
  const docScopeFilter = leadIds.length > 0 ? inArray(leadDocuments.leadId, leadIds) : undefined;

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
    if (
      doc.status === "MISSING" ||
      doc.status === "PENDING" ||
      doc.status === "REQUESTED" ||
      doc.status === "REJECTED"
    ) {
      cur.missing += 1;
    }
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
      if (quickFilter === "HANDOVER" && !l.handoverPending) return false;
      if (quickFilter === "MISSING_DOCS" && l.docSummary.missing === 0) return false;
      return true;
    });

  let assignSummary = undefined;
  if (includeAssignSummary) {
    const pickOriginCount = (allCnt: number, csvCnt: number) =>
      effectiveOrigin === "META"
        ? allCnt - csvCnt
        : effectiveOrigin === "MANUAL_CSV"
        ? csvCnt
        : allCnt;

    let total = 0;
    let unassigned = 0;
    let unassignedMeta = 0;
    let unassignedCsv = 0;
    let originAll = 0;
    let originMeta = 0;
    let originCsv = 0;
    const byId: Record<string, number> = {};
    for (const r of assignFilteredRows) {
      const metaCnt = r.totalCount - r.manualCount;
      originAll += r.totalCount;
      originMeta += metaCnt;
      originCsv += r.manualCount;

      const activeCnt = pickOriginCount(r.totalCount, r.manualCount);
      total += activeCnt;
      if (r.assignedAdvisorId === null) {
        unassigned += activeCnt;
        unassignedCsv += r.manualCount;
        unassignedMeta += metaCnt;
      } else {
        const k = String(r.assignedAdvisorId);
        byId[k] = (byId[k] ?? 0) + activeCnt;
      }
    }

    let totalAll = 0;
    let totalUnassigned = 0;
    let unassignedManual = 0;
    let todayTotal = 0;
    let todayUnassigned = 0;
    const totalById: Record<string, number> = {};
    const todayById: Record<string, number> = {};
    for (const r of assignAllRows) {
      const activeTotal = pickOriginCount(r.totalCount, r.manualCount);
      const activeToday = pickOriginCount(r.todayCount, r.todayManualCount);
      totalAll += activeTotal;
      todayTotal += activeToday;
      unassignedManual += r.manualAutoEligibleCount;
      if (r.assignedAdvisorId === null) {
        totalUnassigned += activeTotal;
        todayUnassigned += activeToday;
      } else {
        const k = String(r.assignedAdvisorId);
        totalById[k] = (totalById[k] ?? 0) + activeTotal;
        todayById[k] = (todayById[k] ?? 0) + activeToday;
      }
    }

    assignSummary = {
      total,
      unassigned,
      unassignedManual,
      unassignedMeta,
      unassignedCsv,
      originAll,
      originMeta,
      originCsv,
      byId,
      totalAll,
      totalUnassigned,
      todayTotal,
      todayUnassigned,
      totalById,
      todayById,
    };
  }

  let pipelineSummary = undefined;
  if (includePipelineSummary) {
    const stageCounts: Record<string, number> = {};
    let totalAll = 0;
    let untouchedCount = 0;
    let retainerPaidCount = 0;
    for (const r of pipelineStageRows) {
      stageCounts[r.stage] = (stageCounts[r.stage] ?? 0) + r.count;
      totalAll += r.count;
      untouchedCount += r.untouched;
      retainerPaidCount += r.retainerPaid;
    }
    const serviceCounts: Partial<Record<ServiceKey, number>> = {};
    for (const r of pipelineServiceRows) {
      serviceCounts[r.service] = r.count;
    }
    pipelineSummary = {
      totalAll,
      stageCounts,
      serviceCounts,
      untouchedCount,
      retainerPaidCount,
    };
  }

  return NextResponse.json({
    leads: enriched,
    totalMatching: totalMatchRow?.count ?? enriched.length,
    ...(assignSummary ? { assignSummary } : {}),
    ...(pipelineSummary ? { pipelineSummary } : {}),
  });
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
