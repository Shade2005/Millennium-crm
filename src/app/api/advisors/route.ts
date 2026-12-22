import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { advisors } from "@/db/schema";
import { getAwayAdvisorIds } from "@/lib/advisor-availability";
import { requireAdmin, requireAuth } from "@/lib/auth";

const HIDDEN_TEAM_EMAILS = new Set([
  "processing@millenniumadvisoryservices.com",
  "processofficer@millenniumadvisoryservices.com",
]);

const AVATAR_PALETTE = [
  "#181817",
  "#2C2B29",
  "#57554F",
  "#7C7970",
  "#9A3412",
  "#3F3D38",
];

const createAdvisorSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["admin", "advisor", "ops"]).default("advisor"),
  title: z.string().min(1).default("Sales Advisor"),
  languages: z.array(z.string()).min(1).default(["English"]),
  services: z
    .array(z.enum(["STUDY", "WORK", "IMMIGRATION", "VISIT"]))
    .min(1)
    .default(["STUDY", "WORK", "IMMIGRATION", "VISIT"]),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const includeInactive =
    auth.advisor.role === "admin" &&
    req.nextUrl.searchParams.get("includeInactive") === "true";

  const [rows, awayIds] = await Promise.all([
    db
      .select({
        id: advisors.id,
        name: advisors.name,
        email: advisors.email,
        role: advisors.role,
        title: advisors.title,
        languages: advisors.languages,
        services: advisors.services,
        avatarColor: advisors.avatarColor,
        active: advisors.active,
        createdAt: advisors.createdAt,
      })
      .from(advisors)
      .where(includeInactive ? undefined : eq(advisors.active, true))
      .orderBy(advisors.id),
    getAwayAdvisorIds(),
  ]);

  const enriched = rows
    .filter((r) => !HIDDEN_TEAM_EMAILS.has(r.email.toLowerCase().trim()))
    .map((r) => ({
      ...r,
      onDuty: !awayIds.has(r.id),
    }));

  // Non-admins only receive their own advisor record
  if (auth.advisor.role !== "admin") {
    return NextResponse.json({
      advisors: enriched.filter((r) => r.id === auth.advisor.id),
    });
  }

  return NextResponse.json({ advisors: enriched });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createAdvisorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter valid name, email, password (6+ chars), and role." },
        { status: 400 }
      );
    }

    const emailNormalized = parsed.data.email.toLowerCase().trim();
    const [existing] = await db
      .select({ id: advisors.id })
      .from(advisors)
      .where(eq(advisors.email, emailNormalized))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "A team member with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const color =
      AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];

    const [created] = await db
      .insert(advisors)
      .values({
        name: parsed.data.name.trim(),
        email: emailNormalized,
        passwordHash,
        role: parsed.data.role,
        title: parsed.data.title.trim(),
        languages: parsed.data.languages,
        services: parsed.data.services,
        avatarColor: color,
        active: true,
      })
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

    return NextResponse.json({ advisor: created }, { status: 201 });
  } catch (error) {
    console.error("Create advisor error:", error);
    return NextResponse.json({ error: "Failed to create team member." }, { status: 500 });
  }
}
