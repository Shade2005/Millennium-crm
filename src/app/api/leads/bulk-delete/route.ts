import { NextRequest, NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const bulkDeleteSchema = z.object({
  leadIds: z.array(z.number().int().positive()).min(1).max(500),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = bulkDeleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Select at least one lead to delete." },
        { status: 400 }
      );
    }

    const deleted = await db
      .delete(leads)
      .where(inArray(leads.id, parsed.data.leadIds))
      .returning({ id: leads.id });

    return NextResponse.json({
      ok: true,
      deletedCount: deleted.length,
    });
  } catch (error) {
    console.error("Bulk delete leads error:", error);
    return NextResponse.json(
      { error: "Failed to delete leads." },
      { status: 500 }
    );
  }
}
