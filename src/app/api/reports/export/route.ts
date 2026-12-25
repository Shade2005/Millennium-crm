import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import ExcelJS from "exceljs";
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

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const base =
    (raw || "Advisor")
      .replace(/[:\\/?*[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || "Advisor";
  if (!used.has(base.toLowerCase())) {
    used.add(base.toLowerCase());
    return base;
  }
  for (let n = 2; n < 99; n++) {
    const suffix = ` (${n})`;
    const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
  }
  return base;
}

function cleanExcelText(val: unknown): string {
  return String(val ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function estimateRowHeight(cells: string[], colWidths: number[]): number {
  let maxLines = 1;
  for (let i = 0; i < cells.length; i++) {
    const text = cells[i] || "";
    if (!text) continue;
    const charsPerLine = Math.max(10, Math.floor((colWidths[i] || 20) * 1.08));
    const paragraphs = text.split("\n");
    let lines = 0;
    for (const p of paragraphs) {
      lines += Math.max(1, Math.ceil(p.length / charsPerLine));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(18, Math.min(180, maxLines * 14 + 6));
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE5E7EB" } },
  left: { style: "thin", color: { argb: "FFE5E7EB" } },
  bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
  right: { style: "thin", color: { argb: "FFE5E7EB" } },
};

function populateWorksheet(
  sheet: ExcelJS.Worksheet,
  rows: {
    id: number;
    fullName: string;
    phone: string;
    createdAt: Date;
  }[],
  remarksByLead: Map<number, { body: string; createdAt: Date }[]>
) {
  let maxRemarks = 1;
  for (const lead of rows) {
    const len = remarksByLead.get(lead.id)?.length ?? 0;
    if (len > maxRemarks) maxRemarks = len;
  }

  const headers = [
    "Date",
    "Lead Name",
    "Phone Number",
    ...Array.from({ length: maxRemarks }, (_, idx) => `Remark ${idx + 1}`),
  ];

  const colWidths = headers.map((_, idx) =>
    idx === 0 ? 13 : idx === 1 ? 22 : idx === 2 ? 17 : 34
  );

  sheet.columns = headers.map((header, idx) => ({
    header,
    key: `col_${idx}`,
    width: colWidths[idx],
  }));

  // Clean print / PDF layout: Landscape A4, fit ALL columns onto 1 page wide, repeat header row
  sheet.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow: "1:1",
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };
  sheet.properties.defaultRowHeight = 18;

  // Clean bold header row with subtle dark tint & bottom border
  const headerRow = sheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10.5, name: "Calibri", color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF181817" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: false };
    cell.border = {
      top: { style: "thin", color: { argb: "FF181817" } },
      left: { style: "thin", color: { argb: "FF3F3F46" } },
      bottom: { style: "medium", color: { argb: "FF181817" } },
      right: { style: "thin", color: { argb: "FF3F3F46" } },
    };
  });

  // Enable Excel AutoFilter across header columns
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: headers.length },
  };

  // Populate data rows with clean borders, zebra striping, text-formatted phones, and proper height
  rows.forEach((lead, rowIdx) => {
    const leadRemarks = remarksByLead.get(lead.id) ?? [];
    const remarkCells = Array.from({ length: maxRemarks }, (_, idx) => {
      const r = leadRemarks[idx];
      if (!r) return "";
      const body = cleanExcelText(r.body);
      return `[${formatDubaiShortDate(r.createdAt)}] ${body}`;
    });

    const values = [
      formatDubaiDate(lead.createdAt),
      cleanExcelText(lead.fullName),
      cleanExcelText(lead.phone),
      ...remarkCells,
    ];

    const addedRow = sheet.addRow(values);
    addedRow.height = estimateRowHeight(values, colWidths);

    const isAlt = rowIdx % 2 === 1;
    const bgArgb = isAlt ? "FFF9FAFB" : "FFFFFFFF";

    for (let c = 1; c <= headers.length; c++) {
      const cell = addedRow.getCell(c);
      cell.font = { size: 10.5, name: "Calibri", color: { argb: "FF181817" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: bgArgb },
      };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: "top",
        horizontal: "left",
        wrapText: c !== 1 && c !== 3,
      };
      // Force Phone Number column as plain text so Excel never converts to scientific notation or formula
      if (c === 3) {
        cell.numFmt = "@";
      }
    }
  });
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
      .select({
        id: advisors.id,
        name: advisors.name,
        role: advisors.role,
        active: advisors.active,
      })
      .from(advisors)
      .orderBy(advisors.id),
  ]);

  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a.name]));
  const leadMap = new Map(createdLeads.map((l) => [l.id, l]));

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

  // Fetch ALL human remarks for the exported leads (chronological: oldest = Remark 1, ...)
  const remarksByLead = new Map<number, { body: string; createdAt: Date }[]>();
  const exportLeadIds = exportLeads.map((l) => l.id);

  if (exportLeadIds.length > 0) {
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

  const dateSlug =
    fromParam && toParam
      ? fromParam === toParam
        ? fromParam
        : `${fromParam}-to-${toParam}`
      : fromParam || "all-time";

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Millennium Advisory CRM";
  workbook.created = new Date();

  let filename: string;

  // Admin "Overall Team" export -> Multi-tab Excel workbook, one tab per sales advisor (excludes ops!)
  if (isAdmin && advisorIdNum === null) {
    const leadsByAdvisorId = new Map<number | null, typeof exportLeads>();
    for (const lead of exportLeads) {
      const key = lead.assignedAdvisorId ?? null;
      const bucket = leadsByAdvisorId.get(key) ?? [];
      bucket.push(lead);
      leadsByAdvisorId.set(key, bucket);
    }

    const salesTeam = allAdvisors
      .filter((a) => a.role === "advisor" && a.active)
      .sort((a, b) => {
        const diff =
          (leadsByAdvisorId.get(b.id)?.length ?? 0) -
          (leadsByAdvisorId.get(a.id)?.length ?? 0);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name);
      });

    const tabs: { name: string; rows: typeof exportLeads }[] = salesTeam.map(
      (adv) => ({
        name: adv.name,
        rows: leadsByAdvisorId.get(adv.id) ?? [],
      })
    );

    for (const [advId, rows] of leadsByAdvisorId.entries()) {
      if (advId === null || rows.length === 0) continue;
      if (!salesTeam.some((a) => a.id === advId)) {
        tabs.push({ name: advisorMap.get(advId) || `Advisor ${advId}`, rows });
      }
    }

    const unassignedRows = leadsByAdvisorId.get(null) ?? [];
    if (unassignedRows.length > 0) {
      tabs.push({ name: "Unassigned", rows: unassignedRows });
    }

    const usedNames = new Set<string>();
    for (const tab of tabs) {
      const sheet = workbook.addWorksheet(sanitizeSheetName(tab.name, usedNames), {
        views: [{ state: "frozen", ySplit: 1 }],
      });
      populateWorksheet(sheet, tab.rows, remarksByLead);
    }

    filename = `millennium-report-team-${dateSlug}.xlsx`;
  } else {
    // Individual advisor export -> Styled single-sheet Excel (.xlsx) so columns, phones & remarks stay crisp
    const advisorName =
      advisorIdNum !== null ? advisorMap.get(advisorIdNum) || "Advisor" : "Team";
    const usedNames = new Set<string>();
    const sheet = workbook.addWorksheet(sanitizeSheetName(advisorName, usedNames), {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    populateWorksheet(sheet, exportLeads, remarksByLead);

    const scopeSlug = advisorName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    filename = `millennium-report-${scopeSlug}-${dateSlug}.xlsx`;
  }

  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
