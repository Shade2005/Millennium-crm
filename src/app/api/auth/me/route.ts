import { NextResponse } from "next/server";
import { getSessionAdvisor } from "@/lib/auth";

export async function GET() {
  const advisor = await getSessionAdvisor();
  return NextResponse.json({ advisor });
}
