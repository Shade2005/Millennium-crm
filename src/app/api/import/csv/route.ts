import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { campaigns } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  classifyCampaignService,
  inferCorridorFromCampaign,
  inferLanguageFromCampaign,
  isExcludedStartupCampaign,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";
import { createLeadWithDefaults } from "@/lib/lead-service";

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const csvText = String(body.csvText || "");
    const mode = (body.mode as "meta_ads" | "leads" | undefined) ?? "meta_ads";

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

    if (mode === "meta_ads") {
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

    // Leads CSV import
    for (const row of parsed.data) {
      const fullName = (row.fullName || row.name || row["Full Name"] || "").trim();
      const phone = (row.phone || row.whatsapp || row["Phone"] || "").trim();
      if (!fullName || !phone) continue;

      const rawCampaign = (row.campaignName || row.campaign || "").trim();
      if (rawCampaign && isExcludedStartupCampaign(rawCampaign)) {
        skippedStartupCount += 1;
        continue;
      }

      const rawService = (row.service || "").toUpperCase();
      const service: ServiceKey =
        rawService === "STUDY" ||
        rawService === "WORK" ||
        rawService === "IMMIGRATION" ||
        rawService === "VISIT"
          ? (rawService as ServiceKey)
          : classifyCampaignService(rawCampaign || row.notes || "");

      const source: LeadSource =
        row.source === "META_AD" ||
        row.source === "WHATSAPP" ||
        row.source === "IG_DM" ||
        row.source === "WALK_IN" ||
        row.source === "REFERRAL"
          ? (row.source as LeadSource)
          : "META_AD";

      await createLeadWithDefaults({
        fullName,
        phone,
        email: row.email || "",
        service,
        source,
        campaignName: rawCampaign || "CSV Lead Import",
        corridor: row.corridor || inferCorridorFromCampaign(rawCampaign),
        language: row.language || inferLanguageFromCampaign(rawCampaign),
        notes: row.notes || "",
      });
      importedCount += 1;
    }

    return NextResponse.json({
      mode: "leads",
      importedCount,
      updatedCount,
      skippedStartupCount,
      skippedZeroSpendCount,
    });
  } catch (error) {
    console.error("CSV import error:", error);
    return NextResponse.json({ error: "Failed to process CSV." }, { status: 500 });
  }
}
