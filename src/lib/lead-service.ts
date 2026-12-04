import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activities, campaigns, leadDocuments, leads } from "@/db/schema";
import {
  SERVICES,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";
import { assignAdvisorForLead } from "@/lib/routing";

export interface CreateLeadInput {
  fullName: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  service: ServiceKey;
  stage?: string;
  source: LeadSource;
  campaignName?: string;
  corridor?: string;
  language?: string;
  assignedAdvisorId?: number | null;
  dealValueAed?: number;
  retainerPaidAed?: number;
  notes?: string;
  nextFollowupAt?: string | null;
  initialMessage?: string;
}

export async function createLeadWithDefaults(input: CreateLeadInput) {
  const serviceDef = SERVICES[input.service];
  const language = input.language?.trim() || "English";
  const campaignName = input.campaignName?.trim() || "Direct WhatsApp";

  // Resolve campaign link if present
  const [matchedCampaign] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(eq(campaigns.name, campaignName))
    .limit(1);

  const assignedAdvisorId =
    input.assignedAdvisorId !== undefined
      ? input.assignedAdvisorId
      : await assignAdvisorForLead(input.service, language);

  const stage = input.stage?.trim() || "New Lead";
  const dealValueAed =
    typeof input.dealValueAed === "number" && input.dealValueAed > 0
      ? input.dealValueAed
      : serviceDef.defaultDealAed;
  const retainerPaidAed =
    typeof input.retainerPaidAed === "number" ? input.retainerPaidAed : 0;

  const isAlreadyContacted = stage !== "New Lead";

  const [created] = await db
    .insert(leads)
    .values({
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      whatsapp: (input.whatsapp || input.phone).trim(),
      email: (input.email || "").trim(),
      service: input.service,
      stage,
      source: input.source,
      campaignId: matchedCampaign?.id ?? null,
      campaignName,
      corridor: input.corridor?.trim() || "UAE -> GBL",
      language,
      assignedAdvisorId,
      dealValueAed,
      retainerPaidAed,
      notes: (input.notes || "").trim(),
      firstContactedAt: isAlreadyContacted ? new Date() : null,
      nextFollowupAt: input.nextFollowupAt
        ? new Date(input.nextFollowupAt)
        : new Date(Date.now() + 15 * 60 * 1000),
    })
    .returning();

  // Auto-generate service-specific document checklist
  if (serviceDef.defaultChecklist.length > 0) {
    await db.insert(leadDocuments).values(
      serviceDef.defaultChecklist.map((doc) => ({
        leadId: created.id,
        label: doc.label,
        required: doc.required,
        status: "MISSING" as const,
        notes: "",
      }))
    );
  }

  // Log initial inbound activity
  const initialBody =
    input.initialMessage?.trim() ||
    `Lead captured via ${input.source} (${campaignName}). Auto-routed for ${serviceDef.label}.`;

  await db.insert(activities).values({
    leadId: created.id,
    advisorId: null,
    type:
      input.source === "WHATSAPP"
        ? "WHATSAPP"
        : input.source === "IG_DM"
        ? "IG_DM"
        : "NOTE",
    direction: "INBOUND",
    body: initialBody,
  });

  return created;
}
