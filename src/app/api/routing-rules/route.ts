import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { advisors, routingRules } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const createRuleSchema = z.object({
  service: z.string().min(1),
  language: z.string().min(1),
  advisorId: z.number().int().positive(),
  priority: z.number().int().min(1).max(100).default(75),
});

const patchRuleSchema = z.object({
  id: z.number().int().positive(),
  active: z.boolean(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rows = await db
    .select({
      id: routingRules.id,
      service: routingRules.service,
      language: routingRules.language,
      advisorId: routingRules.advisorId,
      priority: routingRules.priority,
      active: routingRules.active,
      advisorName: advisors.name,
    })
    .from(routingRules)
    .leftJoin(advisors, eq(routingRules.advisorId, advisors.id))
    .orderBy(desc(routingRules.priority), routingRules.id);

  return NextResponse.json({ rules: rows });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = createRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid routing rule payload" }, { status: 400 });
  }

  const [created] = await db.insert(routingRules).values(parsed.data).returning();
  return NextResponse.json({ rule: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = patchRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const [updated] = await db
    .update(routingRules)
    .set({ active: parsed.data.active })
    .where(eq(routingRules.id, parsed.data.id))
    .returning();

  return NextResponse.json({ rule: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const idParam = req.nextUrl.searchParams.get("id");
  const id = Number(idParam);
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }
  await db.delete(routingRules).where(eq(routingRules.id, id));
  return NextResponse.json({ ok: true });
}
