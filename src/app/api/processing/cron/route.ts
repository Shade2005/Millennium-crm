import { NextRequest, NextResponse } from "next/server";
import { getSessionAdvisor } from "@/lib/auth";
import {
  processDueTaskReminders,
  syncAllProcessingMailboxes,
} from "@/lib/processing-mail";

async function runCron(req: NextRequest) {
  const expectedSecret = process.env.WEBHOOK_SECRET || process.env.SESSION_SECRET || "";
  const providedSecret =
    req.nextUrl.searchParams.get("secret") ||
    req.headers.get("x-cron-secret") ||
    "";

  const authorizedBySecret =
    Boolean(expectedSecret) && providedSecret === expectedSecret;

  if (!authorizedBySecret) {
    const user = await getSessionAdvisor();
    if (!user || (user.role !== "admin" && user.role !== "ops")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const [reminders, mailSync] = await Promise.all([
    processDueTaskReminders(),
    syncAllProcessingMailboxes(),
  ]);

  return NextResponse.json({
    ok: true,
    ranAt: new Date().toISOString(),
    reminders,
    mailSync,
  });
}

export async function GET(req: NextRequest) {
  return runCron(req);
}

export async function POST(req: NextRequest) {
  return runCron(req);
}
