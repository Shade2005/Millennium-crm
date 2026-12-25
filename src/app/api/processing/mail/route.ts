import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { advisors } from "@/db/schema";
import { requireOpsOrAdmin } from "@/lib/auth";
import {
  getProcessingMailConfig,
  processDueTaskReminders,
  saveProcessingMailConfig,
  sendProcessingEmail,
  syncSentMailContacts,
} from "@/lib/processing-mail";

function resolveTargetOwnerId(
  advisor: { id: number; role: "admin" | "advisor" | "ops" },
  requestedOwnerId?: unknown
): number {
  if (advisor.role === "ops") return advisor.id;
  const parsed = Number(requestedOwnerId || 0);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : advisor.id;
}

export async function GET(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const isAdmin = auth.advisor.role === "admin";
  const requestedOwner = req.nextUrl.searchParams.get("ownerAdvisorId");

  let mailboxes: Array<{
    advisorId: number;
    name: string;
    loginEmail: string;
    mailEmail: string;
    configured: boolean;
    lastSyncedAt: string | null;
  }> = [];

  if (isAdmin) {
    const opsUsers = await db
      .select({
        id: advisors.id,
        name: advisors.name,
        email: advisors.email,
      })
      .from(advisors)
      .where(and(eq(advisors.role, "ops"), eq(advisors.active, true)))
      .orderBy(advisors.id);

    mailboxes = await Promise.all(
      opsUsers.map(async (u) => {
        const cfg = await getProcessingMailConfig(u.id);
        return {
          advisorId: u.id,
          name: u.name,
          loginEmail: u.email,
          mailEmail: cfg.email || u.email,
          configured: Boolean(cfg.email && cfg.appPassword),
          lastSyncedAt: cfg.lastSyncedAt,
        };
      })
    );
  }

  let ownerAdvisorId = resolveTargetOwnerId(auth.advisor, requestedOwner);
  // For admins with no explicit selection, default to first active ops user if any
  if (isAdmin && !requestedOwner && mailboxes.length > 0) {
    ownerAdvisorId = mailboxes[0].advisorId;
  }

  const config = await getProcessingMailConfig(ownerAdvisorId);
  return NextResponse.json({
    ownerAdvisorId,
    isAdmin,
    email: config.email,
    configured: Boolean(config.email && config.appPassword),
    lastSyncedAt: config.lastSyncedAt,
    lastSyncSummary: config.lastSyncSummary,
    lastSyncedUid: config.lastSyncedUid,
    mailboxes,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const action = String(body.action || "").trim();
  const ownerAdvisorId = resolveTargetOwnerId(auth.advisor, body.ownerAdvisorId);

  if (action === "save_config") {
    const email = String(body.email || "").trim();
    const appPassword =
      typeof body.appPassword === "string" && body.appPassword.trim()
        ? body.appPassword.trim()
        : undefined;

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Enter a valid Gmail / Google Workspace email address." },
        { status: 400 }
      );
    }

    const current = await getProcessingMailConfig(ownerAdvisorId);
    const emailChanged = current.email && current.email !== email.toLowerCase();

    const saved = await saveProcessingMailConfig(
      {
        email,
        ...(appPassword !== undefined ? { appPassword } : {}),
        // If mailbox address changes, reset sync cursor so it scans the new inbox cleanly
        ...(emailChanged ? { lastSyncedUid: 0, lastSyncedAt: null, lastSyncSummary: "" } : {}),
      },
      ownerAdvisorId
    );

    return NextResponse.json({
      ok: true,
      ownerAdvisorId,
      email: saved.email,
      configured: Boolean(saved.email && saved.appPassword),
    });
  }

  if (action === "sync_sent") {
    const result = await syncSentMailContacts(ownerAdvisorId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ...result, ownerAdvisorId });
  }

  if (action === "auto_sync") {
    const config = await getProcessingMailConfig(ownerAdvisorId);
    if (!config.email || !config.appPassword) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "not_configured",
        ownerAdvisorId,
        scannedMessages: 0,
        contactsCreated: 0,
        emailsLogged: 0,
      });
    }

    const lastMs = config.lastSyncedAt ? Date.parse(config.lastSyncedAt) : 0;
    if (lastMs && Date.now() - lastMs < 20_000) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "cooldown",
        ownerAdvisorId,
        scannedMessages: 0,
        contactsCreated: 0,
        emailsLogged: 0,
      });
    }

    const [result, reminders] = await Promise.all([
      syncSentMailContacts(ownerAdvisorId),
      processDueTaskReminders(),
    ]);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          ownerAdvisorId,
          scannedMessages: result.scannedMessages,
          contactsCreated: result.contactsCreated,
          emailsLogged: result.emailsLogged,
          reminders,
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ ...result, skipped: false, ownerAdvisorId, reminders });
  }

  if (action === "check_reminders") {
    const result = await processDueTaskReminders();
    return NextResponse.json({ ok: true, ...result });
  }

  if (action === "send_test") {
    const target = String(body.to || auth.advisor.email || "").trim();
    if (!target) {
      return NextResponse.json(
        { error: "Enter a recipient email for the test." },
        { status: 400 }
      );
    }
    const res = await sendProcessingEmail({
      to: [target],
      subject: "✅ Millennium Processing CRM — Test Email Connected",
      text: `Your Google Workspace email is connected to Millennium Processing CRM. Task deadline reminders will be sent automatically from this mailbox.`,
      html: `<div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px; max-width: 480px;"><h3 style="margin: 0 0 8px;">Processing CRM Connected</h3><p style="margin: 0; font-size: 14px; color: #475569;">Your Google Workspace mailbox is connected. Task deadline reminders will now be sent automatically.</p></div>`,
      ownerAdvisorId,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, sentTo: target });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
