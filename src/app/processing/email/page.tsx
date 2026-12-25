"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/ToastProvider";

interface MailboxOption {
  advisorId: number;
  name: string;
  loginEmail: string;
  mailEmail: string;
  configured: boolean;
  lastSyncedAt: string | null;
}

interface MailStatus {
  ownerAdvisorId: number;
  isAdmin: boolean;
  email: string;
  configured: boolean;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
  mailboxes: MailboxOption[];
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

  const [selectedOwnerId, setSelectedOwnerId] = useState<number | null>(null);
  const [mailStatus, setMailStatus] = useState<MailStatus>({
    ownerAdvisorId: 0,
    isAdmin: false,
    email: "",
    configured: false,
    lastSyncedAt: null,
    lastSyncSummary: "",
    mailboxes: [],
  });
  const [gmailEmail, setGmailEmail] = useState("");
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [testRecipient, setTestRecipient] = useState("");
  const [syncingMail, setSyncingMail] = useState(false);
  const [savingMail, setSavingMail] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const loadMailStatus = useCallback(async (ownerId?: number | null) => {
    const qs = ownerId && ownerId > 0 ? `?ownerAdvisorId=${ownerId}` : "";
    const res = await fetch(`/api/processing/mail${qs}`);
    if (res.ok) {
      const mJson: MailStatus = await res.json();
      setMailStatus(mJson);
      setSelectedOwnerId(mJson.ownerAdvisorId || null);
      setGmailEmail(mJson.email || "");
    }
  }, []);

  useEffect(() => {
    loadMailStatus();
  }, [loadMailStatus]);

  async function handleSelectMailbox(nextOwnerId: number) {
    setSelectedOwnerId(nextOwnerId);
    setGmailAppPassword("");
    await loadMailStatus(nextOwnerId);
  }

  async function handleSaveMailConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingMail(true);
    try {
      const res = await fetch("/api/processing/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_config",
          ownerAdvisorId: selectedOwnerId,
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
      await loadMailStatus(selectedOwnerId);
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
        body: JSON.stringify({
          action: "sync_sent",
          ownerAdvisorId: selectedOwnerId,
        }),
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
      await loadMailStatus(selectedOwnerId);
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
        body: JSON.stringify({
          action: "send_test",
          ownerAdvisorId: selectedOwnerId,
          to: testRecipient,
        }),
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

  const activeMailbox = mailStatus.mailboxes.find(
    (m) => m.advisorId === selectedOwnerId
  );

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
              Each Processing Team login connects to its own Google Workspace mailbox and syncs only its own Sent Mail contacts.
            </p>
          </div>
          {mailStatus.configured && (
            <div className="text-[12.5px] text-[var(--text-muted)]">
              Last synced:{" "}
              <strong className="text-[var(--text-primary)]">
                {formatDubaiDateTime(mailStatus.lastSyncedAt)}
              </strong>
            </div>
          )}
        </div>

        {/* Admin Mailbox Switcher */}
        {mailStatus.isAdmin && mailStatus.mailboxes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-3">
            <span className="px-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Mailbox
            </span>
            {mailStatus.mailboxes.map((mb) => {
              const active = mb.advisorId === selectedOwnerId;
              return (
                <button
                  key={mb.advisorId}
                  type="button"
                  onClick={() => handleSelectMailbox(mb.advisorId)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[12.5px] font-medium transition ${
                    active
                      ? "border-[var(--brand-blue)] bg-white text-[var(--text-primary)] shadow-sm"
                      : "border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-white/70"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      mb.configured ? "bg-emerald-500" : "bg-amber-400"
                    }`}
                  />
                  <span>{mb.name}</span>
                  <span className="text-[11.5px] text-[var(--text-muted)]">
                    ({mb.loginEmail})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSaveMailConfig}
            className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold">
                  {activeMailbox
                    ? `${activeMailbox.name}'s Gmail Connection`
                    : "Your Google Workspace Gmail Connection"}
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                  Contacts synced from this mailbox are isolated to this login only (Admins can view all).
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
                placeholder="e.g. processing@millenniumadvisoryservices.com"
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
                In Google Account → Security → 2-Step Verification → App Passwords, create one named &quot;Millennium CRM&quot; while signed into{" "}
                <strong>{gmailEmail || "this mailbox"}</strong>.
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
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingMail ? "animate-spin" : ""}`}
                />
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
                Verify that task deadline notifications send cleanly from{" "}
                {mailStatus.email || "this mailbox"}.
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
                While a user has the <strong>Contacts</strong> page open, their own Sent Mail auto-syncs silently on load, when switching back to the tab, and every 30 seconds.
              </p>
              <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                For 24/7 background syncing &amp; task deadline emails when all tabs are closed, create a free job on <strong>cron-job.org</strong> pointing to:
              </p>
              <code className="block overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--text-primary)]">
                https://crm.millenniumadvisoryservices.com/api/processing/cron?secret=YOUR_WEBHOOK_SECRET
              </code>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                This automatically syncs all configured Processing mailboxes and sends due task reminders.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
