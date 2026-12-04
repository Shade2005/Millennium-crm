import { NextResponse } from "next/server";

// Disabled in production RBAC mode: users must authenticate with email/password at /login.
export async function POST() {
  return NextResponse.json(
    { error: "Demo role switching is disabled. Sign in at /login." },
    { status: 403 }
  );
}
