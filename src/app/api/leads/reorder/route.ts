import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const reorderSchema = z.object({
  orderedLeadIds: z.array(z.number().int().positive()).min(1).max(500),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid lead order." }, { status: 400 });
    }

    const { orderedLeadIds } = parsed.data;
    await Promise.all(
      orderedLeadIds.map((id, idx) =>
        db
          .update(leads)
          .set({ sortOrder: idx + 1 })
          .where(eq(leads.id, id))
      )
    );

    return NextResponse.json({ ok: true, count: orderedLeadIds.length });
  } catch (error) {
    console.error("Reorder leads error:", error);
    return NextResponse.json(
      { error: "Failed to save lead order." },
      { status: 500 }
    );
  }
}
