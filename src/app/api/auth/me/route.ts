import { NextResponse } from "next/server";
import {
  getSessionAdvisor,
  isAdvisorAllowedFromCurrentIp,
  OFFICE_IP_ERROR_MESSAGE,
} from "@/lib/auth";

export async function GET() {
  const advisor = await getSessionAdvisor();
  if (!advisor) {
    return NextResponse.json({ advisor: null }, { status: 401 });
  }
  const allowed = await isAdvisorAllowedFromCurrentIp(advisor.role);
  if (!allowed) {
    return NextResponse.json(
      { advisor: null, error: OFFICE_IP_ERROR_MESSAGE, code: "OFFICE_IP_REQUIRED" },
      { status: 403 }
    );
  }
  return NextResponse.json({ advisor });
}
