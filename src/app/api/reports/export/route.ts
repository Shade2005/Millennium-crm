import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { activities, advisors, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import {
  isHumanRemarkActivity,
  isImportedSheetRemark,
  type ServiceKey,
} from "@/lib/domain";

function dubaiDayBounds(dateStr: string): { startMs: number; endMs: number } | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const startMs = Date.UTC(year, month, day, 0, 0, 0, 0) - 4 * 3600_000;
  const endMs = Date.UTC(year, month, day, 23, 59, 59, 999) - 4 * 3600_000;
  return { startMs, endMs };
}

function formatDubaiDate(d: Date): string {
  return d.toLocaleDateString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDubaiShortDate(d: Date): string {
  return d.toLocaleDateString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
  });
}

function csvCell(val: unknown): string {
  const str = String(val ?? "").replace(/\r?\n/g, " ");
  return `"${str.replace(/"/g, '""')}"`;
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

  const advisorIdNum =
    advisorParam !== "ALL" && Number.isInteger(Number(advisorParam))
      ? Number(advisorParam)
      : null;

  const leadCols = {
    id: leads.id,
    fullName: leads.fullName,
    phone: leads.phone,
    source: leads.source,
    campaignName: leads.campaignName,
    createdByAdvisorId: leads.createdByAdvisorId,
    service: leads.service,
    stage: leads.stage,
    assignedAdvisorId: leads.assignedAdvisorId,
    createdAt: leads.createdAt,
  };

  const hasDateRange = rangeStartMs !== null || rangeEndMs !== null;

  // 1. Leads created in the selected date range
  // When a specific date range is selected (e.g. Today / Yesterday / 7D), exclude bulk-imported
  // historical sheet uploads from being pulled just because their upload timestamp fell on that day;
  // they WILL still be included below if an advisor logged a real live CRM remark on them in range.
  const createdConditions = [eq(leads.approvalStatus, "APPROVED")];
  if (hasDateRange) {
    createdConditions.push(
      isNull(leads.createdByAdvisorId),
      ne(leads.campaignName, "CSV Lead Import"),
      ne(leads.campaignName, "Advisor Sheet Import")
    );
  }
  if (advisorIdNum !== null) {
    createdConditions.push(eq(leads.assignedAdvisorId, advisorIdNum));
  }
  if (serviceParam !== "ALL") {
    createdConditions.push(eq(leads.service, serviceParam));
  }
  if (rangeStartMs !== null) {
    createdConditions.push(gte(leads.createdAt, new Date(rangeStartMs)));
  }
  if (rangeEndMs !== null) {
    createdConditions.push(lte(leads.createdAt, new Date(rangeEndMs)));
  }

  // 2. Real CRM activities logged in the selected date range (scoped in SQL by advisor & service!)
  const actRangeConditions = [
    eq(leads.approvalStatus, "APPROVED"),
    ne(activities.type, "STAGE_CHANGE"),
    ne(activities.type, "DOCUMENT"),
  ];
  if (advisorIdNum !== null) {
    actRangeConditions.push(
      or(
        eq(activities.advisorId, advisorIdNum),
        eq(leads.assignedAdvisorId, advisorIdNum)
      )!
    );
  }
  if (serviceParam !== "ALL") {
    actRangeConditions.push(eq(leads.service, serviceParam));
  }
  if (rangeStartMs !== null) {
    actRangeConditions.push(gte(activities.createdAt, new Date(rangeStartMs)));
  }
  if (rangeEndMs !== null) {
    actRangeConditions.push(lte(activities.createdAt, new Date(rangeEndMs)));
  }

  const [createdLeads, rangeActivities, allAdvisors] = await Promise.all([
    db
      .select(leadCols)
      .from(leads)
      .where(and(...createdConditions))
      .orderBy(desc(leads.createdAt))
      .limit(5000),
    db
      .select({
        id: activities.id,
        leadId: activities.leadId,
        advisorId: activities.advisorId,
        type: activities.type,
        direction: activities.direction,
        body: activities.body,
        createdAt: activities.createdAt,
        lead: leadCols,
      })
      .from(activities)
      .innerJoin(leads, eq(activities.leadId, leads.id))
      .where(and(...actRangeConditions))
      .orderBy(desc(activities.createdAt))
      .limit(5000),
    db
      .select({ id: advisors.id, name: advisors.name })
      .from(advisors),
  ]);

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a.name]));
  const leadMap = new Map(createdLeads.map((l) => [l.id, l]));

  // Include any lead (including imported sheet leads) where an advisor logged a real live remark in range
  for (const act of rangeActivities) {
    const parentLead = act.lead;
    if (hasDateRange && isImportedSheetRemark(act, parentLead)) {
      continue;
    }
    const isManualCsvLead =
      parentLead.createdByAdvisorId !== null ||
      parentLead.campaignName === "CSV Lead Import" ||
      parentLead.campaignName === "Advisor Sheet Import";
    if (
      !isHumanRemarkActivity(act, {
        isManualCsvLead,
        leadCreatedAt: parentLead.createdAt,
      })
    ) {
      continue;
    }
    if (!leadMap.has(parentLead.id)) {
      leadMap.set(parentLead.id, parentLead);
    }
  }

  const exportLeads = Array.from(leadMap.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  // 3. Fetch ALL human remarks for the exported leads (chronological: oldest = Remark 1, next = Remark 2, ...)
  const remarksByLead = new Map<number, { body: string; createdAt: Date }[]>();
  const exportLeadIds = exportLeads.map((l) => l.id);

  if (exportLeadIds.length > 0) {
    // Batch in chunks of 500 to keep IN clauses lean
    for (let i = 0; i < exportLeadIds.length; i += 500) {
      const chunk = exportLeadIds.slice(i, i + 500);
      const rows = await db
        .select({
          leadId: activities.leadId,
          advisorId: activities.advisorId,
          type: activities.type,
          direction: activities.direction,
          body: activities.body,
          createdAt: activities.createdAt,
        })
        .from(activities)
        .where(inArray(activities.leadId, chunk))
        .orderBy(asc(activities.createdAt));

      for (const act of rows) {
        const parentLead = leadMap.get(act.leadId);
        const isManualCsvLead = parentLead
          ? parentLead.createdByAdvisorId !== null ||
            parentLead.campaignName === "CSV Lead Import"
          : false;
        if (
          !isHumanRemarkActivity(act, {
            isManualCsvLead,
            leadCreatedAt: parentLead?.createdAt ?? null,
          })
        ) {
          continue;
        }
        const list = remarksByLead.get(act.leadId) ?? [];
        list.push({ body: act.body.trim(), createdAt: act.createdAt });
        remarksByLead.set(act.leadId, list);
      }
    }
  }

  let maxRemarks = 1;
  for (const list of remarksByLead.values()) {
    if (list.length > maxRemarks) maxRemarks = list.length;
  }

  const includeAdvisorCol = isAdmin && advisorIdNum === null;
  const headers: string[] = [
    "Date",
    "Lead Name",
    "Phone Number",
    ...(includeAdvisorCol ? ["Advisor"] : []),
    ...Array.from({ length: maxRemarks }, (_, idx) => `Remark ${idx + 1}`),
  ];

  const csvLines: string[] = [headers.map(csvCell).join(",")];

  for (const lead of exportLeads) {
    const leadRemarks = remarksByLead.get(lead.id) ?? [];
    const remarkCells = Array.from({ length: maxRemarks }, (_, idx) => {
      const r = leadRemarks[idx];
      if (!r) return "";
      return `[${formatDubaiShortDate(r.createdAt)}] ${r.body}`;
    });

    const row: unknown[] = [
      formatDubaiDate(lead.createdAt),
      lead.fullName,
      lead.phone,
      ...(includeAdvisorCol
        ? [lead.assignedAdvisorId ? advisorMap.get(lead.assignedAdvisorId) || "Unassigned" : "Unassigned"]
        : []),
      ...remarkCells,
    ];

    csvLines.push(row.map(csvCell).join(","));
  }

  const scopeSlug =
    advisorIdNum !== null
      ? (advisorMap.get(advisorIdNum) || "advisor")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
      : "team";
  const dateSlug =
    fromParam && toParam
      ? fromParam === toParam
        ? fromParam
        : `${fromParam}-to-${toParam}`
      : fromParam || "all-time";
  const filename = `millennium-report-${scopeSlug}-${dateSlug}.csv`;

  // UTF-8 BOM so Excel opens cleanly with symbols and names intact
  const csvContent = `\uFEFF${csvLines.join("\r\n")}`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
