import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { processDueAutoAssignments } from "@/lib/lead-service";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await processDueAutoAssignments();

  const isAdmin = auth.advisor.role === "admin";

  if (isAdmin) {
    const [approvedRows, pendingRows] = await Promise.all([
      db
        .select({
          id: leads.id,
          fullName: leads.fullName,
        })
        .from(leads)
        .where(eq(leads.approvalStatus, "APPROVED"))
        .orderBy(desc(leads.updatedAt))
        .limit(100),
      db
        .select({
          id: leads.id,
          fullName: leads.fullName,
        })
        .from(leads)
        .where(eq(leads.approvalStatus, "PENDING_APPROVAL"))
        .orderBy(desc(leads.createdAt)),
    ]);

    return NextResponse.json({
      approvedLeads: approvedRows,
      pendingLeads: pendingRows,
    });
  }

  const approvedRows = await db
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
    .limit(100);

  return NextResponse.json({
    approvedLeads: approvedRows,
    pendingLeads: [],
  });
}
