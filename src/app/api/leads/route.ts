import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, advisors, leadDocuments, leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import {
  createLeadWithDefaults,
  processDueAutoAssignments,
} from "@/lib/lead-service";
import {
  isSystemInternalActivity,
  sanitizeNotesForAdvisor,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const createLeadSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required (at least 2 characters)."),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => PHONE_REGEX.test(val.replace(/[\s\-()]/g, "")),
      "Enter a valid phone number with country code (e.g. +971504760038)."
    ),
  whatsapp: z.string().optional(),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || EMAIL_REGEX.test(val),
      "Enter a valid email address (e.g. name@domain.com)."
    )
    .optional(),
  service: z.enum(["STUDY", "WORK", "IMMIGRATION", "VISIT"]),
  stage: z.string().optional(),
  source: z
    .enum(["META_AD", "WHATSAPP", "IG_DM", "WALK_IN", "REFERRAL"])
    .default("WHATSAPP"),
  campaignName: z.string().optional(),
  corridor: z.string().optional(),
  language: z.string().optional(),
  assignedAdvisorId: z.number().int().positive().nullable().optional(),
  dealValueAed: z.number().int().min(0).optional(),
  retainerPaidAed: z.number().int().min(0).optional(),
  notes: z.string().optional(),
  nextFollowupAt: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";
  const sp = req.nextUrl.searchParams;
  const serviceFilter = sp.get("service") as ServiceKey | "ALL" | null;
  const advisorFilter = sp.get("advisorId");
  const sourceFilter = sp.get("source") as LeadSource | "ALL" | null;
  const search = (sp.get("search") || "").trim().toLowerCase();
  const slaFilter = sp.get("sla");

  // Strict RBAC + parallel queries in 1 round-trip
  const [allLeads, allAdvisors, allDocs, allActivities] = await Promise.all([
    isAdmin
      ? db
          .select()
          .from(leads)
          .where(eq(leads.approvalStatus, "APPROVED"))
          .orderBy(asc(leads.sortOrder), desc(leads.createdAt))
      : db
          .select()
          .from(leads)
          .where(
            and(
              eq(leads.approvalStatus, "APPROVED"),
              eq(leads.assignedAdvisorId, auth.advisor.id)
            )
          )
          .orderBy(asc(leads.sortOrder), desc(leads.createdAt)),
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        title: advisors.title,
        avatarColor: advisors.avatarColor,
      })
      .from(advisors),
    db.select().from(leadDocuments),
    db
      .select({
        leadId: activities.leadId,
        advisorId: activities.advisorId,
        body: activities.body,
        type: activities.type,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .orderBy(desc(activities.createdAt)),
  ]);
  const advisorMap = new Map(allAdvisors.map((a) => [a.id, a]));
  const docSummaryMap = new Map<
    number,
    { total: number; verified: number; missing: number; expiringSoon: boolean }
  >();

  const ninetyDaysMs = 90 * 24 * 3600 * 1000;
  const nowMs = Date.now();

  for (const doc of allDocs) {
    const cur = docSummaryMap.get(doc.leadId) ?? {
      total: 0,
      verified: 0,
      missing: 0,
      expiringSoon: false,
    };
    cur.total += 1;
    if (doc.status === "VERIFIED") cur.verified += 1;
    if (doc.status === "MISSING") cur.missing += 1;
    if (doc.expiryDate) {
      const exp = new Date(doc.expiryDate).getTime();
      if (!Number.isNaN(exp) && exp - nowMs <= ninetyDaysMs) {
        cur.expiringSoon = true;
      }
    }
    docSummaryMap.set(doc.leadId, cur);
  }

  const activityMetaMap = new Map<
    number,
    { count: number; latestBody: string; latestAt: string }
  >();
  // Track latest transfer event and latest non-system advisor follow-up per lead
  const transferEventMap = new Map<
    number,
    { fromName: string | null; atMs: number; atIso: string }
  >();
  const latestHumanActMap = new Map<
    number,
    { advisorId: number | null; atMs: number }
  >();

  for (const act of allActivities) {
    const actMs = act.createdAt.getTime();
    if (!transferEventMap.has(act.leadId)) {
      const transferMatch = act.body.match(/^Lead transferred from (.+?) to /);
      if (transferMatch) {
        transferEventMap.set(act.leadId, {
          fromName: transferMatch[1],
          atMs: actMs,
          atIso: act.createdAt.toISOString(),
        });
      }
    }
    if (!isSystemInternalActivity(act) && !latestHumanActMap.has(act.leadId)) {
      latestHumanActMap.set(act.leadId, {
        advisorId: act.advisorId,
        atMs: actMs,
      });
    }

    if (!isAdmin && isSystemInternalActivity(act)) continue;
    const cur = activityMetaMap.get(act.leadId);
    if (!cur) {
      activityMetaMap.set(act.leadId, {
        count: 1,
        latestBody: act.body,
        latestAt: act.createdAt.toISOString(),
      });
    } else {
      cur.count += 1;
    }
  }

  const enriched = allLeads
    .map((l) => {
      const advisor = l.assignedAdvisorId
        ? advisorMap.get(l.assignedAdvisorId) ?? null
        : null;
      const docSummary = docSummaryMap.get(l.id) ?? {
        total: 0,
        verified: 0,
        missing: 0,
        expiringSoon: false,
      };
      const visibleNotes = isAdmin ? l.notes : sanitizeNotesForAdvisor(l.notes);
      const actMeta = activityMetaMap.get(l.id) ?? {
        count: 0,
        latestBody: visibleNotes,
        latestAt: l.createdAt.toISOString(),
      };
      const ageMinutes = Math.floor(
        (nowMs - new Date(l.createdAt).getTime()) / 60000
      );
      const slaBreached = !l.firstContactedAt && ageMinutes > 15;
      const slaPending = !l.firstContactedAt && ageMinutes <= 15;

      const transfer = transferEventMap.get(l.id);
      const latestHuman = latestHumanActMap.get(l.id);
      const handoverPending = Boolean(
        transfer &&
          l.assignedAdvisorId &&
          l.stage !== "Enrolled / Closed" &&
          l.stage !== "Lost" &&
          (!latestHuman ||
            latestHuman.atMs < transfer.atMs ||
            latestHuman.advisorId !== l.assignedAdvisorId)
      );

      return {
        ...l,
        notes: visibleNotes,
        advisor,
        docSummary,
        activityCount: actMeta.count,
        latestMessage: actMeta.latestBody,
        latestActivityAt: actMeta.latestAt,
        slaBreached,
        slaPending,
        ageMinutes,
        handoverPending,
        transferredFrom: handoverPending ? transfer?.fromName ?? null : null,
        transferredAt: handoverPending ? transfer?.atIso ?? null : null,
        isManualUpload:
          l.createdByAdvisorId !== null || l.campaignName === "CSV Lead Import",
      };
    })
    .filter((l) => {
      if (serviceFilter && serviceFilter !== "ALL" && l.service !== serviceFilter) {
        return false;
      }
      if (isAdmin && advisorFilter && advisorFilter !== "ALL") {
        if (String(l.assignedAdvisorId) !== advisorFilter) return false;
      }
      if (sourceFilter && sourceFilter !== "ALL" && l.source !== sourceFilter) {
        return false;
      }
      if (slaFilter === "breach" && !l.slaBreached && !l.slaPending) {
        return false;
      }
      if (search) {
        const hay = [
          l.fullName,
          l.phone,
          l.corridor,
          l.campaignName,
          l.language,
          l.notes,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  return NextResponse.json({ leads: enriched });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please complete all required lead fields.", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // Leads added by Sales Advisors require Admin verification before appearing in CRM views
    const isSalesSubmission = auth.advisor.role !== "admin";
    const input = isSalesSubmission
      ? {
          ...parsed.data,
          assignedAdvisorId: auth.advisor.id,
          approvalStatus: "PENDING_APPROVAL" as const,
          createdByAdvisorId: auth.advisor.id,
        }
      : {
          ...parsed.data,
          approvalStatus: "APPROVED" as const,
          createdByAdvisorId: auth.advisor.id,
        };

    const created = await createLeadWithDefaults(input);
    if (created.isDuplicate) {
      return NextResponse.json(
        {
          error: `Duplicate lead: ${created.fullName} (${created.phone}) already exists in the CRM.`,
          duplicateId: created.id,
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { lead: created, pendingApproval: isSalesSubmission },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create lead error:", error);
    return NextResponse.json({ error: "Failed to create lead." }, { status: 500 });
  }
}
