"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/ToastProvider";

interface MailStatus {
  email: string;
  configured: boolean;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
}

function formatDubaiDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ProcessingEmailSyncPage() {
  const { toast } = useToast();

  const [mailStatus, setMailStatus] = useState<MailStatus>({
    email: "processofficer@millenniumadvisoryservices.com",
    configured: false,
    lastSyncedAt: null,
    lastSyncSummary: "",
  });
  const [gmailEmail, setGmailEmail] = useState("processofficer@millenniumadvisoryservices.com");
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [testRecipient, setTestRecipient] = useState("");
  const [syncingMail, setSyncingMail] = useState(false);
  const [savingMail, setSavingMail] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const loadMailStatus = useCallback(async () => {
    const res = await fetch("/api/processing/mail");
    if (res.ok) {
      const mJson = await res.json();
      setMailStatus(mJson);
      setGmailEmail(mJson.email || "processofficer@millenniumadvisoryservices.com");
    }
  }, []);

  useEffect(() => {
    loadMailStatus();
  }, [loadMailStatus]);

  async function handleSaveMailConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingMail(true);
    try {
      const res = await fetch("/api/processing/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_config",
          email: gmailEmail,
          appPassword: gmailAppPassword || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not save Gmail settings", tone: "danger" });
        return;
      }
      setGmailAppPassword("");
      toast({ message: "Google Workspace Gmail settings saved", tone: "success" });
      await loadMailStatus();
    } finally {
      setSavingMail(false);
    }
  }

  async function handleSyncSentMail() {
    if (syncingMail) return;
    setSyncingMail(true);
    try {
      const res = await fetch("/api/processing/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_sent" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not sync Sent Mail", tone: "danger" });
        return;
      }
      toast({
        message:
          data.contactsCreated > 0
            ? `Synced Sent Mail: ${data.contactsCreated} new contact(s) added, ${data.emailsLogged} email(s) logged`
            : `Sent Mail synced (${data.scannedMessages} message(s) checked — up to date)`,
        tone: "success",
      });
      await loadMailStatus();
    } finally {
      setSyncingMail(false);
    }
  }

  async function handleSendTestEmail() {
    setSendingTest(true);
    try {
      const res = await fetch("/api/processing/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_test", to: testRecipient }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Test email failed", tone: "danger" });
        return;
      }
      toast({ message: `Test email sent to ${data.sentTo}`, tone: "success" });
    } finally {
      setSendingTest(false);
    }
  }

  return (
    <AppShell requireOpsOrAdminPage>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Email Sync & Alerts
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Connect Google Workspace Gmail to auto-add contacts from Sent Mail and email task deadline reminders
            </p>
          </div>
          {mailStatus.configured && (
            <div className="text-[12.5px] text-[var(--text-muted)]">
              Last synced: <strong className="text-[var(--text-primary)]">{formatDubaiDateTime(mailStatus.lastSyncedAt)}</strong>
            </div>
          )}
        </div>

        {/* Warning Banner */}
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3.5 text-[13px] text-red-900"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            strokeWidth={1.8}
          />
          <div>
            <strong className="font-semibold">Do not change these details.</strong>{" "}
            Modifying the Gmail address, App Password, or sync settings below can break automatic Sent Mail contact syncing and task deadline reminder emails for the entire processing team.
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSaveMailConfig}
            className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold">
                  Google Workspace Gmail Connection
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                  Powers both automatic Sent Mail contact creation and task deadline reminder emails.
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                  mailStatus.configured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                {mailStatus.configured ? "Connected" : "Not configured"}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-[12.5px] font-medium">
                Processing Gmail Address
              </label>
              <input
                type="email"
                required
                value={gmailEmail}
                onChange={(e) => setGmailEmail(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px] outline-none focus:border-[var(--brand-blue)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12.5px] font-medium">
                Google Workspace App Password (16 characters)
              </label>
              <input
                type="password"
                value={gmailAppPassword}
                onChange={(e) => setGmailAppPassword(e.target.value)}
                placeholder={
                  mailStatus.configured
                    ? "•••••••••••••••• (leave blank to keep current)"
                    : "Paste 16-character Google App Password"
                }
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px] outline-none focus:border-[var(--brand-blue)]"
              />
              <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                In Google Account → Security → 2-Step Verification → App Passwords, create one named &quot;Millennium CRM&quot; while signed into <strong>{gmailEmail}</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingMail}
                className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {savingMail ? "Saving..." : "Save Gmail Settings"}
              </button>
              <button
                type="button"
                disabled={syncingMail || !mailStatus.configured}
                onClick={handleSyncSentMail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[13px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingMail ? "animate-spin" : ""}`} />
                Sync Sent Mail Now
              </button>
            </div>

            {mailStatus.lastSyncSummary && (
              <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[12.5px] text-[var(--text-secondary)]">
                <strong>Last sync:</strong> {mailStatus.lastSyncSummary}
              </div>
            )}
          </form>

          <div className="space-y-4">
            <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6">
              <h3 className="text-[15px] font-semibold">Send Test Reminder Email</h3>
              <p className="text-[12.5px] text-[var(--text-muted)]">
                Verify that task deadline notifications send cleanly from {mailStatus.email}.
              </p>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="Recipient email (defaults to your login email)"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                />
                <button
                  type="button"
                  disabled={sendingTest || !mailStatus.configured}
                  onClick={handleSendTestEmail}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand-blue)] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingTest ? "Sending..." : "Send Test"}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-6">
              <h3 className="text-[15px] font-semibold">
                Automatic Sync & Deadline Alerts ($0/mo)
              </h3>
              <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                While the <strong>Contacts</strong> page is open, Sent Mail auto-syncs silently on load, when you switch back to the tab, and every 30 seconds.
              </p>
              <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                For 24/7 background syncing &amp; task deadline emails when all tabs are closed, create a free job on <strong>cron-job.org</strong> (every 1–5 minutes) pointing to:
              </p>
              <code className="block overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--text-primary)]">
                https://crm.millenniumadvisoryservices.com/api/processing/cron?secret=YOUR_WEBHOOK_SECRET
              </code>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                This runs both due task reminder emails and Gmail Sent Mail contact syncing automatically.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
