import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { advisors, campaigns, leadDocuments, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import {
  isClosedStage,
  isRetainerOrLater,
  SERVICE_LIST,
  type ServiceKey,
} from "@/lib/domain";
import { processDueAutoAssignments } from "@/lib/lead-service";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";

  const leadSummaryCols = {
    id: leads.id,
    fullName: leads.fullName,
    phone: leads.phone,
    service: leads.service,
    stage: leads.stage,
    corridor: leads.corridor,
    assignedAdvisorId: leads.assignedAdvisorId,
    retainerPaidAed: leads.retainerPaidAed,
    dealValueAed: leads.dealValueAed,
    firstContactedAt: leads.firstContactedAt,
    createdAt: leads.createdAt,
  };

  const [allLeads, allAdvisors, allCampaigns, allDocs] = await Promise.all([
    isAdmin
      ? db
          .select(leadSummaryCols)
          .from(leads)
          .where(eq(leads.approvalStatus, "APPROVED"))
          .orderBy(desc(leads.createdAt))
      : db
          .select(leadSummaryCols)
          .from(leads)
          .where(
            and(
              eq(leads.approvalStatus, "APPROVED"),
              eq(leads.assignedAdvisorId, auth.advisor.id)
            )
          )
          .orderBy(desc(leads.createdAt)),
    isAdmin
      ? db
          .select({
            id: advisors.id,
            name: advisors.name,
            title: advisors.title,
            role: advisors.role,
            avatarColor: advisors.avatarColor,
            active: advisors.active,
          })
          .from(advisors)
      : Promise.resolve([]),
    isAdmin ? db.select().from(campaigns) : Promise.resolve([]),
    db.select().from(leadDocuments),
  ]);

  const now = Date.now();
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);
  const ninetyDaysMs = 90 * 24 * 3600 * 1000;

  const activeLeads = allLeads.filter((l) => l.stage !== "Lost");
  const intakeCount = activeLeads.filter((l) => l.stage === "New Lead").length;
  const reviewCount = activeLeads.filter(
    (l) =>
      l.stage === "Qualified / Assessment" ||
      l.stage === "Docs & Application" ||
      l.stage === "Processing / Filed"
  ).length;
  const activeWorkCount = Math.max(0, activeLeads.length - intakeCount - reviewCount);
  const retainersCollectedAed = allLeads.reduce(
    (sum, l) => sum + (l.retainerPaidAed || 0),
    0
  );
  const totalPipelineValueAed = activeLeads.reduce(
    (sum, l) => sum + (l.dealValueAed || 0),
    0
  );
  const paidLeadsCount = allLeads.filter(
    (l) => l.retainerPaidAed > 0 || isRetainerOrLater(l.service, l.stage)
  ).length;

  let slaMetCount = 0;
  let slaEligibleCount = 0;
  let untouchedBreached = 0;
  for (const l of allLeads) {
    const createdMs = new Date(l.createdAt).getTime();
    if (l.firstContactedAt) {
      slaEligibleCount += 1;
      const diffMins =
        (new Date(l.firstContactedAt).getTime() - createdMs) / 60000;
      if (diffMins <= 15) slaMetCount += 1;
    } else if ((now - createdMs) / 60000 > 15) {
      slaEligibleCount += 1;
      untouchedBreached += 1;
    }
  }
  const slaCompliancePct =
    slaEligibleCount > 0 ? Math.round((slaMetCount / slaEligibleCount) * 100) : 100;
  const conversionPct =
    allLeads.length > 0 ? Math.round((paidLeadsCount / allLeads.length) * 100) : 0;

  const weeklyLeads = [
    { day: "Mon", prior: 4, current: 7 },
    { day: "Tue", prior: 6, current: 9 },
    { day: "Wed", prior: 5, current: 8 },
    { day: "Thu", prior: 3, current: 5 },
    { day: "Fri", prior: 7, current: 10 },
  ];

  const serviceBreakdown = SERVICE_LIST.map((srv) => {
    const srvLeads = allLeads.filter((l) => l.service === srv.key);
    const srvRevenue = srvLeads.reduce((s, l) => s + (l.retainerPaidAed || 0), 0);
    const srvPending = srvLeads
      .filter((l) => l.stage !== "Lost")
      .reduce((s, l) => s + (l.dealValueAed || 0), 0);
    const srvSpend = isAdmin
      ? allCampaigns
          .filter((c) => c.service === srv.key)
          .reduce((s, c) => s + c.spendAed, 0)
      : 0;
    return {
      key: srv.key as ServiceKey,
      label: srv.label,
      shortLabel: srv.shortLabel,
      leadCount: srvLeads.length,
      paidCount: srvLeads.filter((l) => l.retainerPaidAed > 0).length,
      revenueAed: srvRevenue,
      pendingAed: srvPending,
      spendAed: Math.round(srvSpend),
    };
  });

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const docByLead = new Map<number, typeof allDocs>();
  for (const d of allDocs) {
    const arr = docByLead.get(d.leadId) ?? [];
    arr.push(d);
    docByLead.set(d.leadId, arr);
  }

  const priorityQueue = allLeads
    .filter((l) => !isClosedStage(l.stage))
    .map((l) => {
      const ageMins = Math.floor((now - new Date(l.createdAt).getTime()) / 60000);
      const isUntouched = !l.firstContactedAt;
      const expiringDoc = (docByLead.get(l.id) ?? []).find((d) => {
        if (!d.expiryDate) return false;
        const diff = new Date(d.expiryDate).getTime() - now;
        return diff <= ninetyDaysMs;
      });

      let priorityType: "SLA" | "EXPIRY" | null = null;
      let priorityReason = "";
      if (isUntouched) {
        priorityType = "SLA";
        priorityReason =
          ageMins > 15
            ? `Untouched ${ageMins}m (15m SLA breached)`
            : `New lead (${ageMins}m ago)`;
      } else if (expiringDoc) {
        priorityType = "EXPIRY";
        priorityReason = `${expiringDoc.label} expires ${expiringDoc.expiryDate}`;
      }

      return {
        id: l.id,
        fullName: l.fullName,
        phone: l.phone,
        service: l.service,
        stage: l.stage,
        corridor: l.corridor,
        advisorName: isAdmin
          ? l.assignedAdvisorId
            ? advisorMap.get(l.assignedAdvisorId)?.name ?? "Unassigned"
            : "Unassigned"
          : auth.advisor.name,
        priorityType,
        priorityReason,
      };
    })
    .filter((item) => item.priorityType !== null)
    .slice(0, 8);

  const leaderboard = isAdmin
    ? allAdvisors
        .filter((a) => a.role === "advisor" && a.active)
        .map((a) => {
          const owned = allLeads.filter((l) => l.assignedAdvisorId === a.id);
          const closedAed = owned.reduce((s, l) => s + (l.retainerPaidAed || 0), 0);
          const contacted = owned.filter((l) => l.firstContactedAt);
          const avgResponseMins =
            contacted.length > 0
              ? Math.round(
                  contacted.reduce(
                    (s, l) =>
                      s +
                      Math.max(
                        1,
                        (new Date(l.firstContactedAt!).getTime() -
                          new Date(l.createdAt).getTime()) /
                          60000
                      ),
                    0
                  ) / contacted.length
                )
              : 0;
          return {
            id: a.id,
            name: a.name,
            title: a.title,
            avatarColor: a.avatarColor,
            leadCount: owned.length,
            closedAed,
            avgResponseMins,
          };
        })
        .sort((a, b) => b.closedAed - a.closedAed)
    : [];

  return NextResponse.json({
    role: auth.advisor.role,
    kpis: {
      activeLeadsCount: activeLeads.length,
      intakeCount,
      reviewCount,
      activeWorkCount,
      totalLeadsCount: allLeads.length,
      retainersCollectedAed,
      totalPipelineValueAed,
      paidLeadsCount,
      slaCompliancePct,
      slaMetCount,
      slaEligibleCount,
      conversionPct,
      untouchedBreached,
    },
    weeklyLeads,
    serviceBreakdown,
    priorityQueue,
    leaderboard,
  });
}
