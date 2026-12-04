import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, leads } from "@/db/schema";
import { getSessionAdvisor } from "@/lib/auth";

const createActivitySchema = z.object({
  type: z.enum(["NOTE", "CALL", "WHATSAPP", "IG_DM", "FOLLOWUP"]).default("NOTE"),
  direction: z.enum(["INBOUND", "OUTBOUND", "INTERNAL"]).default("OUTBOUND"),
  body: z.string().min(1),
  nextFollowupAt: z.string().nullable().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const leadId = Number(id);
  if (!leadId) {
    return NextResponse.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = createActivitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Message or note cannot be empty." }, { status: 400 });
  }

  const sessionAdvisor = await getSessionAdvisor();

  const [created] = await db
    .insert(activities)
    .values({
      leadId,
      advisorId: sessionAdvisor?.id ?? null,
      type: parsed.data.type,
      direction: parsed.data.direction,
      body: parsed.data.body.trim(),
    })
    .returning();

  const leadUpdates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.direction === "OUTBOUND" && !lead.firstContactedAt) {
    leadUpdates.firstContactedAt = new Date();
    if (lead.stage === "New Lead") {
      leadUpdates.stage = "Contacted";
    }
  }
  if (parsed.data.nextFollowupAt !== undefined) {
    leadUpdates.nextFollowupAt = parsed.data.nextFollowupAt
      ? new Date(parsed.data.nextFollowupAt)
      : null;
  }

  await db.update(leads).set(leadUpdates).where(eq(leads.id, leadId));

  return NextResponse.json(
    {
      activity: {
        ...created,
        advisorName: sessionAdvisor?.name ?? null,
      },
    },
    { status: 201 }
  );
}
