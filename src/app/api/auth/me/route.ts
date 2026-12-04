import { NextResponse } from "next/server";
import { getSessionAdvisor } from "@/lib/auth";

export async function GET() {
  const advisor = await getSessionAdvisor();
  if (!advisor) {
    return NextResponse.json({ advisor: null }, { status: 401 });
  }
  return NextResponse.json({ advisor });
}
