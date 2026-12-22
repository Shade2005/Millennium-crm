import { NextRequest, NextResponse } from "next/server";
import { requireOpsOrAdmin } from "@/lib/auth";
import {
  getProcessingMailConfig,
  processDueTaskReminders,
  saveProcessingMailConfig,
  sendProcessingEmail,
  syncSentMailContacts,
} from "@/lib/processing-mail";

export async function GET() {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const config = await getProcessingMailConfig();
  return NextResponse.json({
    email: config.email,
    configured: Boolean(config.email && config.appPassword),
    lastSyncedAt: config.lastSyncedAt,
    lastSyncSummary: config.lastSyncSummary,
    lastSyncedUid: config.lastSyncedUid,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const action = String(body.action || "").trim();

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

    const saved = await saveProcessingMailConfig({
      email,
      ...(appPassword !== undefined ? { appPassword } : {}),
    });

    return NextResponse.json({
      ok: true,
      email: saved.email,
      configured: Boolean(saved.email && saved.appPassword),
    });
  }

  if (action === "sync_sent") {
    const result = await syncSentMailContacts();
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result);
  }

  if (action === "auto_sync") {
    const config = await getProcessingMailConfig();
    if (!config.email || !config.appPassword) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "not_configured",
        scannedMessages: 0,
        contactsCreated: 0,
        emailsLogged: 0,
      });
    }

    // 20-second cooldown across all open tabs so Gmail IMAP isn't hammered
    const lastMs = config.lastSyncedAt ? Date.parse(config.lastSyncedAt) : 0;
    if (lastMs && Date.now() - lastMs < 20_000) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "cooldown",
        scannedMessages: 0,
        contactsCreated: 0,
        emailsLogged: 0,
      });
    }

    const result = await syncSentMailContacts();
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          scannedMessages: result.scannedMessages,
          contactsCreated: result.contactsCreated,
          emailsLogged: result.emailsLogged,
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ ...result, skipped: false });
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
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, sentTo: target });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
