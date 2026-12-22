import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { advisors, leads } from "@/db/schema";
import { getAwayAdvisorIds, setAdvisorOnDuty } from "@/lib/advisor-availability";
import { requireAdmin, revokeAllSessionsForAdvisor } from "@/lib/auth";

const updateAdvisorSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  role: z.enum(["admin", "advisor", "ops"]).optional(),
  title: z.string().min(1).optional(),
  languages: z.array(z.string()).min(1).optional(),
  services: z
    .array(z.enum(["STUDY", "WORK", "IMMIGRATION", "VISIT"]))
    .min(1)
    .optional(),
  active: z.boolean().optional(),
  onDuty: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const targetId = Number(id);
  if (!targetId) {
    return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(advisors)
    .where(eq(advisors.id, targetId))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Team member not found." }, { status: 404 });
  }

  const body = await req.json();
  const parsed = updateAdvisorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid user update fields." }, { status: 400 });
  }

  const data = parsed.data;

  // Safeguard: prevent admin from demoting or deactivating themselves
  if (targetId === auth.advisor.id) {
    if (data.role && data.role !== "admin") {
      return NextResponse.json(
        { error: "You cannot demote your own admin account." },
        { status: 400 }
      );
    }
    if (data.active === false) {
      return NextResponse.json(
        { error: "You cannot deactivate your own account." },
        { status: 400 }
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (data.name !== undefined) updates.name = data.name.trim();
  if (data.title !== undefined) updates.title = data.title.trim();
  if (data.role !== undefined) updates.role = data.role;
  if (data.languages !== undefined) updates.languages = data.languages;
  if (data.services !== undefined) updates.services = data.services;
  if (data.active !== undefined) updates.active = data.active;

  if (data.email !== undefined) {
    const emailNormalized = data.email.toLowerCase().trim();
    const [conflict] = await db
      .select({ id: advisors.id })
      .from(advisors)
      .where(and(eq(advisors.email, emailNormalized), ne(advisors.id, targetId)))
      .limit(1);
    if (conflict) {
      return NextResponse.json(
        { error: "Another team member already uses this email." },
        { status: 409 }
      );
    }
    updates.email = emailNormalized;
  }

  if (data.password !== undefined) {
    updates.passwordHash = await bcrypt.hash(data.password, 10);
  }

  let updated = {
    id: existing.id,
    name: existing.name,
    email: existing.email,
    role: existing.role,
    title: existing.title,
    languages: existing.languages,
    services: existing.services,
    avatarColor: existing.avatarColor,
    active: existing.active,
  };

  if (Object.keys(updates).length > 0) {
    const [row] = await db
      .update(advisors)
      .set(updates)
      .where(eq(advisors.id, targetId))
      .returning({
        id: advisors.id,
        name: advisors.name,
        email: advisors.email,
        role: advisors.role,
        title: advisors.title,
        languages: advisors.languages,
        services: advisors.services,
        avatarColor: advisors.avatarColor,
        active: advisors.active,
      });
    if (row) updated = row;
  }

  let awayIds: Set<number>;
  if (data.onDuty !== undefined) {
    awayIds = await setAdvisorOnDuty(targetId, data.onDuty);
  } else {
    awayIds = await getAwayAdvisorIds();
  }

  // If deactivated or password reset, invalidate active sessions for security
  if (data.active === false || data.password !== undefined) {
    await revokeAllSessionsForAdvisor(targetId);
  }

  return NextResponse.json({
    advisor: {
      ...updated,
      onDuty: !awayIds.has(targetId),
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  const targetId = Number(id);
  if (!targetId) {
    return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  }

  if (targetId === auth.advisor.id) {
    return NextResponse.json(
      { error: "You cannot delete your own account." },
      { status: 400 }
    );
  }

  // Unassign any leads owned by this user before deleting
  await db
    .update(leads)
    .set({ assignedAdvisorId: null })
    .where(eq(leads.assignedAdvisorId, targetId));

  await db.delete(advisors).where(eq(advisors.id, targetId));
  return NextResponse.json({ ok: true });
}
