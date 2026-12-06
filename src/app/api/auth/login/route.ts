import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { advisors } from "@/db/schema";
import {
  createSession,
  isAdvisorAllowedFromCurrentIp,
  OFFICE_IP_ERROR_MESSAGE,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
    }

    const [advisor] = await db
      .select()
      .from(advisors)
      .where(eq(advisors.email, parsed.data.email.toLowerCase().trim()))
      .limit(1);

    if (!advisor || !advisor.active) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const ok = await bcrypt.compare(parsed.data.password, advisor.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const ipAllowed = await isAdvisorAllowedFromCurrentIp(advisor.role);
    if (!ipAllowed) {
      return NextResponse.json(
        { error: OFFICE_IP_ERROR_MESSAGE, code: "OFFICE_IP_REQUIRED" },
        { status: 403 }
      );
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
    console.error("Login error:", error);
    return NextResponse.json({ error: "Failed to sign in." }, { status: 500 });
  }
}
