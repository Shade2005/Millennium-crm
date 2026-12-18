import { and, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, advisors, campaigns, leads } from "@/db/schema";
import {
  SERVICES,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";
import { hasAnyPresentSalesAdvisor } from "@/lib/advisor-availability";
import { assignAdvisorForLead } from "@/lib/routing";

export const AUTO_ASSIGN_DELAY_MS = 45 * 1000;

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
  approvalStatus?: "APPROVED" | "PENDING_APPROVAL";
  createdByAdvisorId?: number | null;
  dealValueAed?: number;
  retainerPaidAed?: number;
  notes?: string;
  nextFollowupAt?: string | null;
  initialMessage?: string;
  enableAutoAssignTimer?: boolean;
  createdAt?: Date;
  importedRemarks?: string[];
}

/**
 * Processes any unassigned leads whose 45-second manual admin intercept window has elapsed,
 * routing them automatically according to active routing rules.
 */
export async function processDueAutoAssignments(): Promise<number> {
  const now = new Date();
  const dueLeads = await db
    .select({
      id: leads.id,
      service: leads.service,
      language: leads.language,
    })
    .from(leads)
    .where(
      and(
        eq(leads.approvalStatus, "APPROVED"),
        isNull(leads.assignedAdvisorId),
        isNotNull(leads.autoAssignAt),
        lte(leads.autoAssignAt, now)
      )
    );

  if (dueLeads.length === 0) return 0;

  let assignedCount = 0;
  for (const lead of dueLeads) {
    const routedAdvisorId = await assignAdvisorForLead(
      lead.service,
      lead.language
    );

    const [updated] = await db
      .update(leads)
      .set({
        assignedAdvisorId: routedAdvisorId,
        autoAssignAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(leads.id, lead.id), isNull(leads.assignedAdvisorId)))
      .returning({ id: leads.id, assignedAdvisorId: leads.assignedAdvisorId });

    if (updated) {
      assignedCount += 1;
      let advisorName = "Unassigned";
      if (routedAdvisorId !== null) {
        const [adv] = await db
          .select({ name: advisors.name })
          .from(advisors)
          .where(eq(advisors.id, routedAdvisorId))
          .limit(1);
        if (adv?.name) advisorName = adv.name;
      }
      await db.insert(activities).values({
        leadId: lead.id,
        advisorId: null,
        type: "NOTE",
        direction: "INTERNAL",
        body:
          routedAdvisorId !== null
            ? `Auto-assigned to ${advisorName} via routing rules after 45s window.`
            : "45s routing window elapsed (no active advisor matched rules).",
      });
    }
  }

  return assignedCount;
}

/**
 * Auto-assigns unassigned approved leads immediately using active routing rules.
 * When leadIds is omitted, targets unassigned leads without a pending timer.
 */
export async function autoAssignLeadsByIds(
  leadIds?: number[],
  actorAdvisorId?: number | null
): Promise<number> {
  const conditions = [
    eq(leads.approvalStatus, "APPROVED"),
    isNull(leads.assignedAdvisorId),
  ];

  if (leadIds && leadIds.length > 0) {
    conditions.push(inArray(leads.id, leadIds));
  } else {
    conditions.push(isNull(leads.autoAssignAt));
    // Never auto-route manually uploaded/created leads in bulk "Auto Assign All"
    conditions.push(isNull(leads.createdByAdvisorId));
  }

  const targetLeads = await db
    .select({
      id: leads.id,
      service: leads.service,
      language: leads.language,
    })
    .from(leads)
    .where(and(...conditions));

  if (targetLeads.length === 0) return 0;

  let assignedCount = 0;
  for (const lead of targetLeads) {
    const routedAdvisorId = await assignAdvisorForLead(
      lead.service,
      lead.language
    );
    if (routedAdvisorId === null) continue;

    const [updated] = await db
      .update(leads)
      .set({
        assignedAdvisorId: routedAdvisorId,
        autoAssignAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(leads.id, lead.id), isNull(leads.assignedAdvisorId)))
      .returning({ id: leads.id });

    if (updated) {
      assignedCount += 1;
      const [adv] = await db
        .select({ name: advisors.name })
        .from(advisors)
        .where(eq(advisors.id, routedAdvisorId))
        .limit(1);

      await db.insert(activities).values({
        leadId: lead.id,
        advisorId: actorAdvisorId ?? null,
        type: "NOTE",
        direction: "INTERNAL",
        body: `Auto-assigned to ${adv?.name || "Advisor"} via routing rules.`,
      });
    }
  }

  return assignedCount;
}

export function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "").replace(/^00/, "");
}

export async function findDuplicateLead(
  phone: string,
  whatsapp?: string,
  email?: string
) {
  const targetDigits = Array.from(
    new Set(
      [normalizePhoneDigits(phone), normalizePhoneDigits(whatsapp)].filter(
        (d) => d.length >= 7 && d !== "971500000000"
      )
    )
  );
  const targetEmail = (email || "").trim().toLowerCase();

  if (targetDigits.length === 0 && !targetEmail) return null;

  const conditions = [];
  for (const digits of targetDigits) {
    conditions.push(
      sql`ltrim(regexp_replace(${leads.phone}, '\\D', '', 'g'), '0') = ltrim(${digits}, '0')`
    );
    conditions.push(
      sql`ltrim(regexp_replace(${leads.whatsapp}, '\\D', '', 'g'), '0') = ltrim(${digits}, '0')`
    );
  }
  if (targetEmail) {
    conditions.push(sql`lower(trim(${leads.email})) = ${targetEmail}`);
  }

  const [match] = await db
    .select()
    .from(leads)
    .where(or(...conditions))
    .limit(1);

  return match ?? null;
}

export async function createLeadWithDefaults(input: CreateLeadInput) {
  const duplicate = await findDuplicateLead(
    input.phone,
    input.whatsapp,
    input.email
  );
  if (duplicate) {
    return { ...duplicate, isDuplicate: true as const };
  }

  const serviceDef = SERVICES[input.service];
  const language = input.language?.trim() || "English";
  const campaignName = input.campaignName?.trim() || "Direct WhatsApp";

  // Resolve campaign link if present
  const [matchedCampaign] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(eq(campaigns.name, campaignName))
    .limit(1);

  const approvalStatus = input.approvalStatus ?? "APPROVED";
  // Only automatic Meta webhook leads get the 45s auto-assign timer; if everyone is Away (e.g. after 6 PM), leave Unassigned immediately
  const hasExplicitAdvisor = input.assignedAdvisorId !== undefined;
  const assignedAdvisorId = hasExplicitAdvisor ? input.assignedAdvisorId : null;
  let autoAssignAt: Date | null = null;
  if (
    !hasExplicitAdvisor &&
    approvalStatus === "APPROVED" &&
    input.enableAutoAssignTimer === true
  ) {
    const anyPresent = await hasAnyPresentSalesAdvisor();
    if (anyPresent) {
      autoAssignAt = new Date(Date.now() + AUTO_ASSIGN_DELAY_MS);
    }
  }

  const stage = input.stage?.trim() || "New Lead";
  const dealValueAed =
    typeof input.dealValueAed === "number" && input.dealValueAed > 0
      ? input.dealValueAed
      : 0;
  const retainerPaidAed =
    typeof input.retainerPaidAed === "number" ? input.retainerPaidAed : 0;

  const isAlreadyContacted = stage !== "New Lead";
  const effectiveCreatedAt = input.createdAt ?? new Date();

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
      autoAssignAt,
      approvalStatus,
      createdByAdvisorId: input.createdByAdvisorId ?? null,
      dealValueAed,
      retainerPaidAed,
      notes: (input.notes || "").trim(),
      firstContactedAt: isAlreadyContacted ? effectiveCreatedAt : null,
      nextFollowupAt: null,
      createdAt: effectiveCreatedAt,
      updatedAt: effectiveCreatedAt,
    })
    .returning();

  // Documents start empty by default; advisors add and name tracked documents per case.

  // Log initial inbound activity
  const initialBody =
    input.initialMessage?.trim() ||
    (autoAssignAt
      ? `Lead captured via ${input.source} (${campaignName}). Pending manual admin assignment (auto-routes in 45s).`
      : assignedAdvisorId === null
      ? `Lead captured via ${input.source} (${campaignName}). Pending manual assignment.`
      : `Lead captured via ${input.source} (${campaignName}). Routed for ${serviceDef.label}.`);

  const activityRows: {
    leadId: number;
    advisorId: number | null;
    type: "WHATSAPP" | "IG_DM" | "NOTE";
    direction: "INBOUND" | "INTERNAL";
    body: string;
    createdAt: Date;
  }[] = [
    {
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
      createdAt: effectiveCreatedAt,
    },
  ];

  if (input.importedRemarks && input.importedRemarks.length > 0) {
    input.importedRemarks.forEach((remark, idx) => {
      const text = remark.trim();
      if (!text) return;
      activityRows.push({
        leadId: created.id,
        advisorId: assignedAdvisorId ?? input.createdByAdvisorId ?? null,
        type: "NOTE",
        direction: "INTERNAL",
        body: text,
        createdAt: new Date(effectiveCreatedAt.getTime() + (idx + 1) * 60_000),
      });
    });
  }

  await db.insert(activities).values(activityRows);

  return { ...created, isDuplicate: false as const };
}
