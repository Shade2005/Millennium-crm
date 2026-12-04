import { NextRequest, NextResponse } from "next/server";
import type { ServiceKey } from "@/lib/domain";
import { createLeadWithDefaults } from "@/lib/lead-service";

const KEYWORD_TO_SERVICE: Record<string, { service: ServiceKey; campaign: string }> = {
  STUDY: { service: "STUDY", campaign: "IG Reel - Comment STUDY" },
  WORK: { service: "WORK", campaign: "IG Reel - Comment WORK" },
  VISIT: { service: "VISIT", campaign: "IG Reel - Comment VISIT" },
  PR: { service: "IMMIGRATION", campaign: "IG Reel - Comment PR" },
  RESIDENCY: { service: "IMMIGRATION", campaign: "IG Reel - Comment PR" },
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const keyword = String(body.keyword || "STUDY").trim().toUpperCase();
    const mapped = KEYWORD_TO_SERVICE[keyword] ?? {
      service: (body.service as ServiceKey) || "STUDY",
      campaign: `IG Reel - Comment ${keyword}`,
    };

    const created = await createLeadWithDefaults({
      fullName: String(body.fullName || "Instagram Lead"),
      phone: String(body.phone || "+971500000000"),
      email: String(body.email || ""),
      service: body.service || mapped.service,
      source: "IG_DM",
      campaignName: mapped.campaign,
      corridor: String(body.corridor || "UAE -> CAN"),
      language: String(body.language || "English"),
      initialMessage: String(
        body.message || `Commented ${keyword} on Instagram Reel — automated checklist DM sent.`
      ),
    });

    return NextResponse.json({ ok: true, lead: created }, { status: 201 });
  } catch (error) {
    console.error("Instagram webhook error:", error);
    return NextResponse.json({ error: "Webhook failed" }, { status: 500 });
  }
}
