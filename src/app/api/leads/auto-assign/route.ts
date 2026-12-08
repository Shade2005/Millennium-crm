import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { autoAssignLeadsByIds } from "@/lib/lead-service";

const autoAssignSchema = z.object({
  leadIds: z.array(z.number().int().positive()).max(1000).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = autoAssignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid lead selection for auto-assign." },
        { status: 400 }
      );
    }

    const assignedCount = await autoAssignLeadsByIds(
      parsed.data.leadIds,
      auth.advisor.id
    );

    return NextResponse.json({ assignedCount });
  } catch (error) {
    console.error("Auto-assign error:", error);
    return NextResponse.json(
      { error: "Failed to auto-assign leads." },
      { status: 500 }
    );
  }
}
