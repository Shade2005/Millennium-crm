import { NextRequest, NextResponse } from "next/server";
import {
  classifyCampaignService,
  inferCorridorFromCampaign,
  inferLanguageFromCampaign,
  type ServiceKey,
} from "@/lib/domain";
import { createLeadWithDefaults } from "@/lib/lead-service";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const campaignName = String(body.campaignName || "Direct WhatsApp").trim();
    const message = String(body.message || "Inbound WhatsApp inquiry").trim();

    const service: ServiceKey =
      body.service && ["STUDY", "WORK", "IMMIGRATION", "VISIT"].includes(body.service)
        ? body.service
        : classifyCampaignService(`${campaignName} ${message}`);

    const created = await createLeadWithDefaults({
      fullName: String(body.fullName || "WhatsApp Lead"),
      phone: String(body.phone || "+971500000000"),
      service,
      source: "WHATSAPP",
      campaignName,
      corridor: String(body.corridor || inferCorridorFromCampaign(campaignName)),
      language: String(body.language || inferLanguageFromCampaign(campaignName)),
      initialMessage: message,
    });

    return NextResponse.json({ ok: true, lead: created }, { status: 201 });
  } catch (error) {
    console.error("WhatsApp webhook error:", error);
    return NextResponse.json({ error: "Webhook failed" }, { status: 500 });
  }
}
