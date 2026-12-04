import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { advisors } from "@/db/schema";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth";

const switchSchema = z.object({
  advisorId: z.number().int().positive(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid advisorId" }, { status: 400 });
    }

    const [advisor] = await db
      .select()
      .from(advisors)
      .where(eq(advisors.id, parsed.data.advisorId))
      .limit(1);

    if (!advisor || !advisor.active) {
      return NextResponse.json({ error: "Advisor not found" }, { status: 404 });
    }

    const token = await createSession(advisor.id);
    const res = NextResponse.json({
      advisor: {
        id: advisor.id,
        name: advisor.name,
        email: advisor.email,
        role: advisor.role,
        title: advisor.title,
        languages: advisor.languages,
        services: advisor.services,
        avatarColor: advisor.avatarColor,
      },
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });

    return res;
  } catch (error) {
    console.error("Switch demo user error:", error);
    return NextResponse.json({ error: "Failed to switch user" }, { status: 500 });
  }
}
