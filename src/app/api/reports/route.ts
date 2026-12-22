import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { activities, advisors, leads } from "@/db/schema";
import { getAwayAdvisorIds } from "@/lib/advisor-availability";
import { requireAuth } from "@/lib/auth";
import {
  isClosedStage,
  isHumanRemarkActivity,
  isImportedSheetRemark,
  isRetainerOrLater,
  type ServiceKey,
} from "@/lib/domain";

/**
 * Parse a YYYY-MM-DD calendar date in Asia/Dubai (UTC+4) to UTC timestamps.
 */
function dubaiDayBounds(dateStr: string): { startMs: number; endMs: number } | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  // Dubai is UTC+4 (no DST): 00:00:00+04:00 = UTC - 4h
  const startMs = Date.UTC(year, month, day, 0, 0, 0, 0) - 4 * 3600_000;
  const endMs = Date.UTC(year, month, day, 23, 59, 59, 999) - 4 * 3600_000;
  return { startMs, endMs };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const isAdmin = auth.advisor.role === "admin";
  const sp = req.nextUrl.searchParams;
  const fromParam = (sp.get("from") || "").trim();
  const toParam = (sp.get("to") || "").trim();
  const requestedAdvisor = (sp.get("advisorId") || "ALL").trim();
  const advisorParam = isAdmin ? requestedAdvisor : String(auth.advisor.id);
  const serviceParam = (sp.get("service") || "ALL").trim() as ServiceKey | "ALL";

  const fromBounds = fromParam ? dubaiDayBounds(fromParam) : null;
  const toBounds = toParam ? dubaiDayBounds(toParam) : null;
  const rangeStartMs = fromBounds ? fromBounds.startMs : null;
  const rangeEndMs = toBounds
    ? toBounds.endMs
    : fromBounds
    ? fromBounds.endMs
    : null;

  const inRange = (d: Date) => {
    const ms = d.getTime();
    if (rangeStartMs !== null && ms < rangeStartMs) return false;
    if (rangeEndMs !== null && ms > rangeEndMs) return false;
    return true;
  };

  const advisorIdNum =
    advisorParam !== "ALL" && Number.isInteger(Number(advisorParam))
      ? Number(advisorParam)
      : null;

  const leadConditions = [eq(leads.approvalStatus, "APPROVED")];
  if (!isAdmin) {
    leadConditions.push(eq(leads.assignedAdvisorId, auth.advisor.id));
  }
  if (serviceParam !== "ALL") {
    leadConditions.push(eq(leads.service, serviceParam));
  }
  if (rangeStartMs !== null) {
    leadConditions.push(gte(leads.createdAt, new Date(rangeStartMs)));
  }
  if (rangeEndMs !== null) {
    leadConditions.push(lte(leads.createdAt, new Date(rangeEndMs)));
  }

  // Scope activities directly in SQL (joined with leads) so advisor/service filters apply BEFORE limit(2000)
  const actConditions = [
    eq(leads.approvalStatus, "APPROVED"),
    ne(activities.type, "STAGE_CHANGE"),
    ne(activities.type, "DOCUMENT"),
  ];
  if (serviceParam !== "ALL") {
    actConditions.push(eq(leads.service, serviceParam));
  }
  if (advisorIdNum !== null) {
    actConditions.push(
      or(
        eq(activities.advisorId, advisorIdNum),
        eq(leads.assignedAdvisorId, advisorIdNum)
      )!
    );
  }
  if (rangeStartMs !== null) {
    actConditions.push(gte(activities.createdAt, new Date(rangeStartMs)));
  }
  if (rangeEndMs !== null) {
    actConditions.push(lte(activities.createdAt, new Date(rangeEndMs)));
  }

  const [serviceAndDateLeads, allAdvisors, rangeActivities, awayIds] = await Promise.all([
    db
      .select({
        id: leads.id,
        fullName: leads.fullName,
        phone: leads.phone,
        campaignName: leads.campaignName,
        createdByAdvisorId: leads.createdByAdvisorId,
        service: leads.service,
        stage: leads.stage,
        assignedAdvisorId: leads.assignedAdvisorId,
        firstContactedAt: leads.firstContactedAt,
        retainerPaidAed: leads.retainerPaidAed,
        dealValueAed: leads.dealValueAed,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(and(...leadConditions)),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        role: advisors.role,
        title: advisors.title,
        avatarColor: advisors.avatarColor,
        active: advisors.active,
      })
      .from(advisors)
      .orderBy(advisors.id),
    db
      .select({
        id: activities.id,
        leadId: activities.leadId,
        advisorId: activities.advisorId,
        type: activities.type,
        direction: activities.direction,
        body: activities.body,
        createdAt: activities.createdAt,
        leadName: leads.fullName,
        leadPhone: leads.phone,
        leadStage: leads.stage,
        leadService: leads.service,
        leadAssignedAdvisorId: leads.assignedAdvisorId,
        leadCreatedByAdvisorId: leads.createdByAdvisorId,
        leadCampaignName: leads.campaignName,
        leadCreatedAt: leads.createdAt,
      })
      .from(activities)
      .innerJoin(leads, eq(activities.leadId, leads.id))
      .where(and(...actConditions))
      .orderBy(desc(activities.createdAt))
      .limit(2000),
    getAwayAdvisorIds(),
  ]);

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const salesAdvisors = allAdvisors.filter((a) => a.role === "advisor" && a.active);

  const scopedLeads =
    advisorParam === "ALL"
      ? serviceAndDateLeads
      : serviceAndDateLeads.filter(
          (l) => String(l.assignedAdvisorId) === advisorParam
        );

  let contactedCount = 0;
  let untouchedCount = 0;
  let qualifiedPlusCount = 0;
  let lostCount = 0;
  let paidCasesCount = 0;
  let retainerCollectedAed = 0;
  let pendingBalanceAed = 0;

  for (const l of scopedLeads) {
    if (l.firstContactedAt || l.stage !== "New Lead") {
      contactedCount += 1;
    } else {
      untouchedCount += 1;
    }

    if (l.stage === "Lost") {
      lostCount += 1;
    } else if (l.stage !== "New Lead" && l.stage !== "Contacted") {
      qualifiedPlusCount += 1;
    }

    if (l.retainerPaidAed > 0 || isRetainerOrLater(l.service, l.stage)) {
      paidCasesCount += 1;
    }
    retainerCollectedAed += l.retainerPaidAed;
    if (!isClosedStage(l.stage) || l.stage === "Enrolled / Closed") {
      pendingBalanceAed += l.dealValueAed;
    }
  }

  const totalLeads = scopedLeads.length;
  const contactedPct =
    totalLeads > 0 ? Math.round((contactedCount / totalLeads) * 100) : 0;
  const conversionPct =
    totalLeads > 0 ? Math.round((paidCasesCount / totalLeads) * 100) : 0;

  // Real human remarks filtered by activity.createdAt in range + service + advisor
  const remarkCountByAdvisor = new Map<number, number>();
  const remarks: {
    id: number;
    leadId: number;
    leadName: string;
    leadPhone: string;
    leadStage: string;
    leadService: ServiceKey;
    advisorId: number | null;
    advisorName: string;
    advisorColor: string;
    type: string;
    body: string;
    createdAt: string;
  }[] = [];

  const hasDateRange = rangeStartMs !== null || rangeEndMs !== null;

  for (const act of rangeActivities) {
    const leadMeta = {
      createdByAdvisorId: act.leadCreatedByAdvisorId,
      campaignName: act.leadCampaignName,
      createdAt: act.leadCreatedAt,
    };
    // Exclude bulk-imported historical sheet remarks from date-filtered daily views
    if (hasDateRange && isImportedSheetRemark(act, leadMeta)) {
      continue;
    }
    const isManualCsvLead =
      act.leadCreatedByAdvisorId !== null ||
      act.leadCampaignName === "CSV Lead Import" ||
      act.leadCampaignName === "Advisor Sheet Import";
    if (
      !isHumanRemarkActivity(act, {
        isManualCsvLead,
        leadCreatedAt: act.leadCreatedAt,
      })
    ) {
      continue;
    }

    const effectiveAdvisorId = act.advisorId ?? act.leadAssignedAdvisorId ?? null;
    if (effectiveAdvisorId !== null) {
      remarkCountByAdvisor.set(
        effectiveAdvisorId,
        (remarkCountByAdvisor.get(effectiveAdvisorId) ?? 0) + 1
      );
    }

    if (
      advisorParam !== "ALL" &&
      String(effectiveAdvisorId) !== advisorParam &&
      String(act.leadAssignedAdvisorId) !== advisorParam
    ) {
      continue;
    }

    if (remarks.length < 500) {
      const adv = effectiveAdvisorId ? advisorMap.get(effectiveAdvisorId) : null;
      remarks.push({
        id: act.id,
        leadId: act.leadId,
        leadName: act.leadName,
        leadPhone: act.leadPhone,
        leadStage: act.leadStage,
        leadService: act.leadService,
        advisorId: effectiveAdvisorId,
        advisorName: adv?.name || "Admin",
        advisorColor: adv?.avatarColor || "#181817",
        type: act.type,
        body: act.body,
        createdAt: act.createdAt.toISOString(),
      });
    }
  }

  // Per-advisor 8-column breakdown (admin-only)
  const advisorBreakdown = isAdmin
    ? salesAdvisors.map((adv) => {
        const advLeads = serviceAndDateLeads.filter(
          (l) => l.assignedAdvisorId === adv.id
        );
        let advNew = 0;
        let advContacted = 0;
        let advQualifiedPlus = 0;
        let advLost = 0;
        let advRetainer = 0;
        let advPending = 0;

        for (const l of advLeads) {
          if (l.stage === "New Lead") advNew += 1;
          else if (l.stage === "Contacted") advContacted += 1;
          else if (l.stage === "Lost") advLost += 1;
          else advQualifiedPlus += 1;

          advRetainer += l.retainerPaidAed;
          advPending += l.dealValueAed;
        }

        return {
          id: adv.id,
          name: adv.name,
          avatarColor: adv.avatarColor,
          onDuty: !awayIds.has(adv.id),
          leads: advLeads.length,
          untouched: advNew,
          contacted: advContacted,
          qualifiedPlus: advQualifiedPlus,
          lost: advLost,
          remarksLogged: remarkCountByAdvisor.get(adv.id) ?? 0,
          retainerCollectedAed: advRetainer,
          pendingBalanceAed: advPending,
        };
      })
    : [];

  // Sort advisors by leads desc, then remarks desc
  advisorBreakdown.sort(
    (a, b) => b.leads - a.leads || b.remarksLogged - a.remarksLogged || a.name.localeCompare(b.name)
  );

  return NextResponse.json({
    summary: {
      totalLeads,
      contactedCount,
      contactedPct,
      untouchedCount,
      qualifiedPlusCount,
      lostCount,
      paidCasesCount,
      retainerCollectedAed,
      pendingBalanceAed,
      conversionPct,
    },
    advisorBreakdown,
    remarks,
  });
}
