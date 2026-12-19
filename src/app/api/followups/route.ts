import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, isNotNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { activities, advisors, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { isHumanRemarkActivity, type ServiceKey } from "@/lib/domain";

function getDubaiTodayBoundsUtc(): { startMs: number; endMs: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = fmt.format(new Date()).split("-").map(Number);
  const startMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 4 * 3600_000;
  const endMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 4 * 3600_000;
  return { startMs, endMs };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const isAdmin = auth.advisor.role === "admin";
  const sp = req.nextUrl.searchParams;
  const requestedAdvisor = (sp.get("advisorId") || "ALL").trim();
  const serviceParam = (sp.get("service") || "ALL").trim() as ServiceKey | "ALL";
  const closedStages = ["Lost", "Approved / Closed", "Enrolled / Closed"];

  const conditions = [
    eq(leads.approvalStatus, "APPROVED"),
    isNotNull(leads.nextFollowupAt),
    notInArray(leads.stage, closedStages),
  ];

  if (!isAdmin) {
    conditions.push(eq(leads.assignedAdvisorId, auth.advisor.id));
  } else if (requestedAdvisor !== "ALL") {
    const advNum = Number(requestedAdvisor);
    if (Number.isInteger(advNum) && advNum > 0) {
      conditions.push(eq(leads.assignedAdvisorId, advNum));
    }
  }

  if (serviceParam !== "ALL") {
    conditions.push(eq(leads.service, serviceParam));
  }

  const [rows, allAdvisors] = await Promise.all([
    db
      .select({
        id: leads.id,
        fullName: leads.fullName,
        phone: leads.phone,
        whatsapp: leads.whatsapp,
        service: leads.service,
        stage: leads.stage,
        corridor: leads.corridor,
        language: leads.language,
        assignedAdvisorId: leads.assignedAdvisorId,
        campaignName: leads.campaignName,
        createdByAdvisorId: leads.createdByAdvisorId,
        nextFollowupAt: leads.nextFollowupAt,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(and(...conditions))
      .orderBy(asc(leads.nextFollowupAt))
      .limit(500),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        avatarColor: advisors.avatarColor,
        role: advisors.role,
        active: advisors.active,
      })
      .from(advisors)
      .orderBy(advisors.id),
  ]);

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const leadIds = rows.map((r) => r.id);
  const latestRemarkMap = new Map<number, { body: string; createdAt: string }>();

  if (leadIds.length > 0) {
    const actRows = await db
      .select({
        leadId: activities.leadId,
        advisorId: activities.advisorId,
        type: activities.type,
        direction: activities.direction,
        body: activities.body,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .where(inArray(activities.leadId, leadIds))
      .orderBy(desc(activities.createdAt))
      .limit(1500);

    const leadMetaMap = new Map(rows.map((r) => [r.id, r]));
    for (const act of actRows) {
      if (latestRemarkMap.has(act.leadId)) continue;
      const l = leadMetaMap.get(act.leadId);
      const isManualCsvLead = l
        ? l.createdByAdvisorId !== null ||
          l.campaignName === "CSV Lead Import" ||
          l.campaignName === "Advisor Sheet Import"
        : false;
      if (
        !isHumanRemarkActivity(act, {
          isManualCsvLead,
          leadCreatedAt: l?.createdAt ?? null,
        })
      ) {
        continue;
      }
      latestRemarkMap.set(act.leadId, {
        body: act.body.trim(),
        createdAt: act.createdAt.toISOString(),
      });
    }
  }

  const nowMs = Date.now();
  const { endMs: dubaiEndOfTodayMs } = getDubaiTodayBoundsUtc();

  let overdueCount = 0;
  let todayCount = 0;
  let upcomingCount = 0;

  const items = rows.map((row) => {
    const dueMs = row.nextFollowupAt ? row.nextFollowupAt.getTime() : nowMs;
    let bucket: "OVERDUE" | "TODAY" | "UPCOMING";
    if (dueMs < nowMs) {
      bucket = "OVERDUE";
      overdueCount += 1;
    } else if (dueMs <= dubaiEndOfTodayMs) {
      bucket = "TODAY";
      todayCount += 1;
    } else {
      bucket = "UPCOMING";
      upcomingCount += 1;
    }

    const adv = row.assignedAdvisorId ? advisorMap.get(row.assignedAdvisorId) : null;
    const latestRemark = latestRemarkMap.get(row.id) ?? null;

    return {
      id: row.id,
      fullName: row.fullName,
      phone: row.phone,
      whatsapp: row.whatsapp,
      service: row.service,
      stage: row.stage,
      corridor: row.corridor,
      language: row.language,
      assignedAdvisorId: row.assignedAdvisorId,
      advisorName: adv?.name || "Unassigned",
      advisorColor: adv?.avatarColor || "#181817",
      nextFollowupAt: row.nextFollowupAt!.toISOString(),
      bucket,
      latestRemark: latestRemark?.body ?? "",
      latestRemarkAt: latestRemark?.createdAt ?? null,
    };
  });

  return NextResponse.json({
    counts: {
      total: items.length,
      overdue: overdueCount,
      today: todayCount,
      upcoming: upcomingCount,
      dueOrOverdue: overdueCount + todayCount,
    },
    items,
  });
}
