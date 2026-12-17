import { NextRequest, NextResponse } from "next/server";
import {
  buildMetaFormNotesAndMessage,
  classifyCampaignService,
  inferCorridorFromCampaign,
  inferCorridorFromFormAnswers,
  inferLanguageFromCampaign,
  isExcludedStartupCampaign,
  normalizeMetaLanguage,
  type ServiceKey,
} from "@/lib/domain";
import { createLeadWithDefaults } from "@/lib/lead-service";

/**
 * Meta Webhook Verification Handshake (GET)
 * Configure Callback URL: https://crm.millenniumadvisoryservices.com/api/webhooks/meta
 * Configure Verify Token: matches META_VERIFY_TOKEN (or WEBHOOK_SECRET)
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token");
  const challenge = sp.get("hub.challenge");

  const expectedToken =
    process.env.META_VERIFY_TOKEN || process.env.WEBHOOK_SECRET;

  if (mode === "subscribe" && token && expectedToken && token === expectedToken) {
    return new NextResponse(challenge || "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

interface MetaFieldData {
  name?: string;
  values?: string[];
}

function pickField(fields: MetaFieldData[], candidates: string[]): string {
  for (const cand of candidates) {
    const found = fields.find(
      (f) => f.name?.toLowerCase() === cand.toLowerCase()
    );
    if (found?.values?.[0]) return found.values[0].trim();
  }
  return "";
}

function pickLanguageField(fields: MetaFieldData[]): string {
  const exact = pickField(fields, [
    "preferred_language_for_your_advisor_call",
    "preffered_language",
    "preferred_language",
    "language",
  ]);
  if (exact) return exact;

  const partial = fields.find(
    (f) => f.name?.toLowerCase().includes("language") && f.values?.[0]
  );
  return partial?.values?.[0]?.trim() || "";
}

function pickFieldByIncludes(fields: MetaFieldData[], needle: string): string {
  const found = fields.find(
    (f) => f.name?.toLowerCase().includes(needle.toLowerCase()) && f.values?.[0]
  );
  return found?.values?.[0]?.trim() || "";
}

const MAIN_PAGE_ID = "1319571181237096";

function resolvePageAccessToken(pageId?: string): string {
  const pid = String(pageId || "").trim();

  if (pid && process.env.META_PAGE_TOKENS) {
    try {
      const parsed = JSON.parse(process.env.META_PAGE_TOKENS) as Record<
        string,
        string
      >;
      if (parsed && typeof parsed[pid] === "string" && parsed[pid].trim()) {
        return parsed[pid].trim();
      }
    } catch (err) {
      console.error("Invalid META_PAGE_TOKENS JSON:", err);
    }
  }

  if (pid) {
    const perPage = process.env[`META_PAGE_ACCESS_TOKEN_${pid}`];
    if (perPage && perPage.trim()) return perPage.trim();
  }

  if (
    pid === MAIN_PAGE_ID &&
    process.env.META_PAGE_ACCESS_TOKEN_MAIN?.trim()
  ) {
    return process.env.META_PAGE_ACCESS_TOKEN_MAIN.trim();
  }

  return (process.env.META_PAGE_ACCESS_TOKEN || "").trim();
}

/**
 * Meta Lead Ads Webhook Receiver (POST)
 * Handles both:
 * 1) Official Meta Graph API `leadgen` webhook payloads (`object: "page"`)
 * 2) Direct JSON payloads (from Settings live test simulator or Make/Zapier)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // 1) Official Meta Lead Ads webhook payload
    if (body?.object === "page" && Array.isArray(body.entry)) {
      const createdLeads = [];
      let ignoredCount = 0;
      let missingTokenPages = 0;

      for (const entry of body.entry) {
        const pageId = String(entry?.id || "").trim();
        const accessToken = resolvePageAccessToken(pageId);
        if (!accessToken) {
          console.error(
            `No Meta Page Access Token configured for pageId=${pageId || "unknown"}`
          );
          missingTokenPages += 1;
          continue;
        }

        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const change of changes) {
          if (change?.field !== "leadgen") continue;
          const leadgenId = change?.value?.leadgen_id;
          if (!leadgenId) continue;

          const graphUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(
            String(leadgenId)
          )}?fields=field_data,campaign_name,ad_name,form_id,platform&access_token=${encodeURIComponent(
            accessToken
          )}`;

          const graphRes = await fetch(graphUrl);
          if (!graphRes.ok) {
            console.error("Meta Graph API fetch failed:", await graphRes.text());
            continue;
          }

          const leadData = await graphRes.json();
          const campaignName = String(
            leadData.campaign_name || leadData.ad_name || "Meta Lead Ad"
          ).trim();

          if (isExcludedStartupCampaign(campaignName)) {
            ignoredCount += 1;
            continue;
          }

          const fieldData: MetaFieldData[] = Array.isArray(leadData.field_data)
            ? leadData.field_data
            : [];

          const fullName =
            pickField(fieldData, ["full_name", "name", "first_name"]) ||
            "Meta Ad Lead";
          const phone =
            pickField(fieldData, [
              "phone_number",
              "whatsapp_number",
              "phone",
              "mobile",
            ]) || "+971500000000";
          const email = pickField(fieldData, ["email", "work_email"]);
          const rawLang = pickLanguageField(fieldData);
          const language =
            normalizeMetaLanguage(rawLang) || inferLanguageFromCampaign(campaignName);

          const livingRaw =
            pickFieldByIncludes(fieldData, "currently_living") ||
            pickField(fieldData, ["country"]);
          const destinationRaw = pickFieldByIncludes(fieldData, "destination");

          const service = classifyCampaignService(campaignName);
          const corridor = inferCorridorFromFormAnswers(
            livingRaw,
            destinationRaw,
            campaignName
          );

          const adName = String(leadData.ad_name || "").trim();
          const platform = String(leadData.platform || "").trim();
          const { notes, initialMessage } = buildMetaFormNotesAndMessage(
            fieldData.map((f) => ({
              key: f.name || "",
              value: f.values?.[0] || "",
            })),
            { campaignName, adName, platform }
          );

          const created = await createLeadWithDefaults({
            fullName,
            phone,
            email,
            service,
            source: "META_AD",
            campaignName,
            corridor,
            language,
            notes,
            enableAutoAssignTimer: true,
            initialMessage,
          });

          if (created.isDuplicate) {
            ignoredCount += 1;
          } else {
            createdLeads.push(created);
          }
        }
      }

      if (missingTokenPages > 0 && createdLeads.length === 0 && ignoredCount === 0) {
        return NextResponse.json(
          { error: "No Meta Page Access Token configured for incoming page." },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          createdCount: createdLeads.length,
          ignoredCount,
          missingTokenPages,
        },
        { status: 200 }
      );
    }

    // 2) Direct JSON payload (Settings simulator / Make / Zapier)
    const campaignName = String(body.campaignName || "Meta Lead Ad").trim();

    if (isExcludedStartupCampaign(campaignName)) {
      return NextResponse.json(
        {
          ignored: true,
          reason: "Excluded Startup Services / Company Formation campaign.",
        },
        { status: 202 }
      );
    }

    const service: ServiceKey =
      body.service && ["STUDY", "WORK", "IMMIGRATION", "VISIT"].includes(body.service)
        ? body.service
        : classifyCampaignService(campaignName);

    const created = await createLeadWithDefaults({
      fullName: String(body.fullName || "Meta Ad Lead"),
      phone: String(body.phone || "+971500000000"),
      email: String(body.email || ""),
      service,
      source: "META_AD",
      campaignName,
      corridor: String(body.corridor || inferCorridorFromCampaign(campaignName)),
      language:
        normalizeMetaLanguage(
          String(
            body.language || body.preffered_language || body.preferred_language || ""
          )
        ) || inferLanguageFromCampaign(campaignName),
      enableAutoAssignTimer: true,
      initialMessage: String(
        body.message || `Submitted Meta Lead Ad form on campaign "${campaignName}".`
      ),
    });

    return NextResponse.json(
      {
        ok: true,
        duplicate: created.isDuplicate,
        lead: created,
      },
      { status: created.isDuplicate ? 200 : 201 }
    );
  } catch (error) {
    console.error("Meta webhook error:", error);
    return NextResponse.json({ error: "Webhook failed" }, { status: 500 });
  }
}
