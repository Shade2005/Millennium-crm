import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { campaigns } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  buildMetaFormNotesAndMessage,
  classifyCampaignService,
  inferCorridorFromCampaign,
  inferCorridorFromFormAnswers,
  inferDefaultsFromPhone,
  inferLanguageFromCampaign,
  isExcludedStartupCampaign,
  normalizeMetaLanguage,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";
import { createLeadWithDefaults } from "@/lib/lead-service";
import { parseAdvisorSheetCsv } from "@/lib/sheet-csv-parser";

function normalizePhone(raw: string | undefined): string {
  if (!raw) return "";
  return raw.trim().replace(/^p:/i, "").trim();
}

function pickCsvFieldByIncludes(
  row: Record<string, string>,
  needle: string
): string {
  const lowerNeedle = needle.toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (k.toLowerCase().includes(lowerNeedle) && v?.trim()) {
      return v.trim();
    }
  }
  return "";
}

function isMetaLeadFormRow(row: Record<string, string>): boolean {
  const hasLeadCols =
    "full_name" in row ||
    "phone_number" in row ||
    "whatsapp_number" in row ||
    "form_id" in row;
  const hasCampaignMetricCols =
    "Amount spent (AED)" in row ||
    "spend_aed" in row ||
    "Results" in row ||
    "results" in row;
  return hasLeadCols && !hasCampaignMetricCols;
}

const KNOWN_HEADER_KEYS = new Set([
  "fullname",
  "full_name",
  "full name",
  "name",
  "phone",
  "phone_number",
  "whatsapp",
  "whatsapp_number",
  "email",
]);

function hasRecognizedLeadHeaders(fields?: string[]): boolean {
  if (!fields || fields.length === 0) return false;
  return fields.some((f) => KNOWN_HEADER_KEYS.has(f.trim().toLowerCase()));
}

function isKnownLanguageValue(val: string): boolean {
  const v = val.trim().toLowerCase();
  return [
    "english",
    "malayalam",
    "hindi",
    "punjabi",
    "gujarati",
    "tamil",
    "nepali",
    "filipino",
    "tagalog",
    "sinhala",
    "arabic",
  ].some((l) => v.includes(l));
}

function mapHeaderlessRowToRecord(cells: string[]): Record<string, string> | null {
  const cleaned = cells.map((c) => (c ?? "").trim());
  if (cleaned.every((c) => !c)) return null;

  const emailIdx = cleaned.findIndex((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c));
  const phoneIndices: number[] = [];
  cleaned.forEach((c, idx) => {
    const digits = c.replace(/^p:/i, "").replace(/[\s\-()]/g, "");
    if (/^\+?\d{8,15}$/.test(digits)) {
      phoneIndices.push(idx);
    }
  });

  if (phoneIndices.length === 0) return null;

  const primaryPhoneIdx =
    phoneIndices.find((idx) => /^p:/i.test(cleaned[idx]) || cleaned[idx].startsWith("+")) ??
    phoneIndices[0];
  const secondaryPhoneIdx = phoneIndices.find((idx) => idx !== primaryPhoneIdx);

  const phone = normalizePhone(cleaned[primaryPhoneIdx]);
  const whatsapp = secondaryPhoneIdx !== undefined ? normalizePhone(cleaned[secondaryPhoneIdx]) : phone;
  const email = emailIdx >= 0 ? cleaned[emailIdx] : "";

  const langIdx = cleaned.findIndex((c) => isKnownLanguageValue(c));
  const language = langIdx >= 0 ? cleaned[langIdx] : "";

  // Name is typically right before the primary phone column in headerless Meta/sheet exports
  let nameIdx = -1;
  if (primaryPhoneIdx > 0 && cleaned[primaryPhoneIdx - 1]) {
    nameIdx = primaryPhoneIdx - 1;
  } else {
    nameIdx = cleaned.findIndex(
      (c, idx) =>
        c &&
        idx !== primaryPhoneIdx &&
        idx !== secondaryPhoneIdx &&
        idx !== emailIdx &&
        idx !== langIdx &&
        !/^[A-Z]{2}$/.test(c)
    );
  }

  let fullName = nameIdx >= 0 ? cleaned[nameIdx] : "";
  if (!fullName || /^[?\W_]+$/.test(fullName)) {
    fullName = email ? email.split("@")[0] : "CSV Lead";
  }

  const usedIndices = new Set(
    [primaryPhoneIdx, secondaryPhoneIdx, emailIdx, langIdx, nameIdx].filter(
      (i): i is number => i !== undefined && i >= 0
    )
  );
  const extras = cleaned.filter((c, idx) => c && !usedIndices.has(idx));
  const countryCode = extras.find((c) => /^[A-Z]{2}$/.test(c)) || "";
  const noteParts = extras.filter((c) => c !== countryCode);
  const jobHint = noteParts[0] || "";

  return {
    full_name: fullName,
    phone_number: phone,
    whatsapp_number: whatsapp,
    email,
    language,
    country: countryCode,
    "which_job_are_you_looking_for?": jobHint,
    notes: [
      ...noteParts.map((p) => p.replace(/_/g, " ")),
      countryCode ? `Country: ${countryCode}` : "",
    ]
      .filter(Boolean)
      .join(" | "),
  };
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const csvText = String(body.csvText || "");
    const mode = (body.mode as "meta_ads" | "leads" | undefined) ?? "meta_ads";
    const targetAdvisorId =
      typeof body.targetAdvisorId === "number" && body.targetAdvisorId > 0
        ? body.targetAdvisorId
        : null;

    if (!csvText.trim()) {
      return NextResponse.json({ error: "CSV content is empty." }, { status: 400 });
    }

    const parsed = Papa.parse<Record<string, string>>(csvText, {
      header: true,
      skipEmptyLines: true,
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      return NextResponse.json({ error: "Unable to parse CSV format." }, { status: 400 });
    }

    let importedCount = 0;
    let updatedCount = 0;
    let skippedStartupCount = 0;
    let skippedZeroSpendCount = 0;
    let skippedDuplicateCount = 0;

    if (mode === "meta_ads") {
      if (parsed.data.length > 0 && isMetaLeadFormRow(parsed.data[0])) {
        return NextResponse.json(
          {
            error:
              "This looks like a Meta Lead Ads Leads CSV, not a Campaign Performance export. Please upload it on the Assign Leads page.",
          },
          { status: 400 }
        );
      }

      for (const row of parsed.data) {
        const campaignName = (row["Campaign name"] || row["campaign_name"] || "").trim();
        if (!campaignName) continue;

        if (isExcludedStartupCampaign(campaignName)) {
          skippedStartupCount += 1;
          continue;
        }

        const spend = Number(row["Amount spent (AED)"] || row["spend_aed"] || 0) || 0;
        const results = Number(row["Results"] || row["results"] || 0) || 0;
        const impressions = Number(row["Impressions"] || row["impressions"] || 0) || 0;
        const reach = Number(row["Reach"] || row["reach"] || 0) || 0;

        if (spend <= 0 && results <= 0) {
          skippedZeroSpendCount += 1;
          continue;
        }

        const service = classifyCampaignService(campaignName);
        const corridor = inferCorridorFromCampaign(campaignName);
        const language = inferLanguageFromCampaign(campaignName);
        const channel = campaignName.toLowerCase().includes("whatsapp")
          ? "WHATSAPP_AD"
          : "META_AD";

        const [existing] = await db
          .select({ id: campaigns.id })
          .from(campaigns)
          .where(eq(campaigns.name, campaignName))
          .limit(1);

        if (existing) {
          await db
            .update(campaigns)
            .set({
              spendAed: spend,
              resultsCount: Math.round(results),
              impressions: Math.round(impressions),
              reach: Math.round(reach),
              service,
              corridor,
              language,
            })
            .where(eq(campaigns.id, existing.id));
          updatedCount += 1;
        } else {
          await db.insert(campaigns).values({
            name: campaignName,
            channel,
            service,
            corridor,
            language,
            spendAed: spend,
            resultsCount: Math.round(results),
            impressions: Math.round(impressions),
            reach: Math.round(reach),
            periodLabel: `${row["Reporting starts"] || "Oct 31"} - ${row["Reporting ends"] || "Nov 29, 2026"}`,
          });
          importedCount += 1;
        }
      }

      return NextResponse.json({
        mode: "meta_ads",
        importedCount,
        updatedCount,
        skippedStartupCount,
        skippedZeroSpendCount,
      });
    }

    // Leads CSV import (supports headered CSVs, Meta Lead Ads exports, and multi-section advisor sheets)
    if (!hasRecognizedLeadHeaders(parsed.meta.fields)) {
      const sheetLeads = parseAdvisorSheetCsv(csvText);
      const stageBreakdown: Record<string, number> = {};
      for (const item of sheetLeads) {
        const created = await createLeadWithDefaults({
          fullName: item.fullName,
          phone: item.phone,
          whatsapp: item.whatsapp,
          email: item.email,
          service: item.service,
          stage: item.stage,
          source: "META_AD",
          campaignName: targetAdvisorId ? "Advisor Sheet Import" : "CSV Lead Import",
          corridor: item.corridor,
          language: item.language,
          assignedAdvisorId: targetAdvisorId,
          createdByAdvisorId: auth.advisor.id,
          enableAutoAssignTimer: false,
          notes: item.notes,
          createdAt: item.createdAt,
          importedRemarks: item.remarks,
        });
        if (created.isDuplicate) {
          skippedDuplicateCount += 1;
        } else {
          importedCount += 1;
          stageBreakdown[item.stage] = (stageBreakdown[item.stage] ?? 0) + 1;
        }
      }

      return NextResponse.json({
        mode: "leads",
        importedCount,
        updatedCount,
        skippedStartupCount,
        skippedZeroSpendCount,
        skippedDuplicateCount,
        stageBreakdown,
      });
    }

    for (const row of parsed.data) {
      const fullName = (
        row.fullName ||
        row.name ||
        row["Full Name"] ||
        row.full_name ||
        ""
      ).trim();
      const phone = normalizePhone(
        row.phone ||
          row.phone_number ||
          row.whatsapp ||
          row.whatsapp_number ||
          row["Phone"]
      );
      if (!fullName || !phone) continue;

      const whatsapp = normalizePhone(row.whatsapp_number || row.whatsapp) || phone;

      const rawCampaign = (
        row.campaignName ||
        row.campaign ||
        row.campaign_name ||
        row.ad_name ||
        row.form_name ||
        ""
      ).trim();
      if (rawCampaign && isExcludedStartupCampaign(rawCampaign)) {
        skippedStartupCount += 1;
        continue;
      }

      const rawService = (row.service || "").toUpperCase();
      const jobHint = row["which_job_are_you_looking_for?"] || "";
      const service: ServiceKey =
        rawService === "STUDY" ||
        rawService === "WORK" ||
        rawService === "IMMIGRATION" ||
        rawService === "VISIT"
          ? (rawService as ServiceKey)
          : classifyCampaignService(
              `${rawCampaign} ${row.form_name || ""} ${jobHint} ${row.notes || ""}`
            );

      const source: LeadSource =
        row.source === "META_AD" ||
        row.source === "WHATSAPP" ||
        row.source === "IG_DM" ||
        row.source === "WALK_IN" ||
        row.source === "REFERRAL"
          ? (row.source as LeadSource)
          : "META_AD";

      const phoneDefaults = inferDefaultsFromPhone(phone, service);
      const campaignCorridor = inferCorridorFromCampaign(rawCampaign);
      const livingRaw =
        pickCsvFieldByIncludes(row, "currently_living") ||
        (row.country || "").trim();
      const destinationRaw = pickCsvFieldByIncludes(row, "destination");
      const fallbackCorridor =
        campaignCorridor !== "UAE -> GBL"
          ? campaignCorridor
          : phoneDefaults?.corridor || campaignCorridor;
      const corridor =
        row.corridor?.trim() ||
        inferCorridorFromFormAnswers(
          livingRaw,
          destinationRaw,
          rawCampaign,
          fallbackCorridor
        );

      const rawCsvLang =
        row.language ||
        row.preffered_language ||
        row.preferred_language ||
        pickCsvFieldByIncludes(row, "language");
      const language =
        normalizeMetaLanguage(rawCsvLang) ||
        (rawCampaign ? inferLanguageFromCampaign(rawCampaign) : "") ||
        phoneDefaults?.language ||
        "English";

      const formLabel = (row.form_name || rawCampaign || "CSV Lead Import").trim();
      const { notes, initialMessage } = buildMetaFormNotesAndMessage(
        Object.entries(row).map(([key, value]) => ({ key, value: value || "" })),
        {
          campaignName: formLabel,
          adName: (row.ad_name || "").trim(),
          platform: (row.platform || "").trim(),
          baseNotes: (row.notes || "").trim(),
        }
      );

      const created = await createLeadWithDefaults({
        fullName,
        phone,
        whatsapp,
        email: (row.email || "").trim(),
        service,
        source,
        campaignName: rawCampaign || "CSV Lead Import",
        corridor,
        language,
        assignedAdvisorId: targetAdvisorId,
        createdByAdvisorId: auth.advisor.id,
        enableAutoAssignTimer: false,
        notes,
        initialMessage:
          row.form_name || row.ad_name ? initialMessage : undefined,
      });
      if (created.isDuplicate) {
        skippedDuplicateCount += 1;
      } else {
        importedCount += 1;
      }
    }

    return NextResponse.json({
      mode: "leads",
      importedCount,
      updatedCount,
      skippedStartupCount,
      skippedZeroSpendCount,
      skippedDuplicateCount,
    });
  } catch (error) {
    console.error("CSV import error:", error);
    return NextResponse.json({ error: "Failed to process CSV." }, { status: 500 });
  }
}
