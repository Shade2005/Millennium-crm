import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { advisors } from "@/db/schema";

export async function GET() {
  const rows = await db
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
    })
    .from(advisors)
    .where(eq(advisors.active, true))
    .orderBy(advisors.id);

  return NextResponse.json({ advisors: rows });
}
