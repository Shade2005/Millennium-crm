import { NextResponse } from "next/server";
import { and, desc, eq, isNotNull, lte, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { processDueAutoAssignments } from "@/lib/lead-service";

function getDubaiEndOfTodayUtc(): Date {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = fmt.format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 4 * 3600_000);
}

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";
  const dubaiTodayEnd = getDubaiEndOfTodayUtc();
  const closedStages = ["Lost", "Approved / Closed", "Enrolled / Closed"];

  if (isAdmin) {
    const [approvedRows, pendingRows, [dueRow]] = await Promise.all([
      db
        .select({
          id: leads.id,
          fullName: leads.fullName,
        })
        .from(leads)
        .where(eq(leads.approvalStatus, "APPROVED"))
        .orderBy(desc(leads.updatedAt))
        .limit(25),
      db
        .select({
          id: leads.id,
          fullName: leads.fullName,
        })
        .from(leads)
        .where(eq(leads.approvalStatus, "PENDING_APPROVAL"))
        .orderBy(desc(leads.createdAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leads)
        .where(
          and(
            eq(leads.approvalStatus, "APPROVED"),
            isNotNull(leads.nextFollowupAt),
            lte(leads.nextFollowupAt, dubaiTodayEnd),
            notInArray(leads.stage, closedStages)
          )
        ),
    ]);

    return NextResponse.json({
      approvedLeads: approvedRows,
      pendingLeads: pendingRows,
      dueFollowupsCount: dueRow?.count ?? 0,
    });
  }

  const [approvedRows, [dueRow]] = await Promise.all([
    db
      .select({
        id: leads.id,
        fullName: leads.fullName,
      })
      .from(leads)
      .where(
        and(
          eq(leads.approvalStatus, "APPROVED"),
          eq(leads.assignedAdvisorId, auth.advisor.id)
        )
      )
      .orderBy(desc(leads.updatedAt))
      .limit(25),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(
        and(
          eq(leads.approvalStatus, "APPROVED"),
          eq(leads.assignedAdvisorId, auth.advisor.id),
          isNotNull(leads.nextFollowupAt),
          lte(leads.nextFollowupAt, dubaiTodayEnd),
          notInArray(leads.stage, closedStages)
        )
      ),
  ]);

  return NextResponse.json({
    approvedLeads: approvedRows,
    pendingLeads: [],
    dueFollowupsCount: dueRow?.count ?? 0,
  });
}
