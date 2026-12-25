import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { and, eq, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  advisors,
  crmSettings,
  processingActivities,
  processingContacts,
  processingTasks,
} from "@/db/schema";

const LEGACY_MAIL_SETTINGS_KEY = "processing_mail_config";
const INTERNAL_DOMAIN = "millenniumadvisoryservices.com";

export function getMailSettingsKey(ownerAdvisorId?: number | null): string {
  return ownerAdvisorId && ownerAdvisorId > 0
    ? `${LEGACY_MAIL_SETTINGS_KEY}:${ownerAdvisorId}`
    : LEGACY_MAIL_SETTINGS_KEY;
}

export interface ProcessingMailConfig {
  email: string;
  appPassword: string;
  lastSyncedUid: number;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
}

export async function getProcessingMailConfig(
  ownerAdvisorId?: number | null
): Promise<ProcessingMailConfig> {
  const key = getMailSettingsKey(ownerAdvisorId);
  const [row] = await db
    .select()
    .from(crmSettings)
    .where(eq(crmSettings.key, key))
    .limit(1);

  const val = (row?.value ?? {}) as Partial<ProcessingMailConfig>;

  // Default mailbox email to that specific advisor's login email when unconfigured
  let fallbackEmail = "";
  if (!val.email && ownerAdvisorId && ownerAdvisorId > 0) {
    const [adv] = await db
      .select({ email: advisors.email })
      .from(advisors)
      .where(eq(advisors.id, ownerAdvisorId))
      .limit(1);
    fallbackEmail = adv?.email || "";
  }

  return {
    email: (val.email || fallbackEmail).trim().toLowerCase(),
    appPassword: (val.appPassword || "").replace(/\s+/g, ""),
    lastSyncedUid: typeof val.lastSyncedUid === "number" ? val.lastSyncedUid : 0,
    lastSyncedAt: typeof val.lastSyncedAt === "string" ? val.lastSyncedAt : null,
    lastSyncSummary:
      typeof val.lastSyncSummary === "string" ? val.lastSyncSummary : "",
  };
}

export async function saveProcessingMailConfig(
  patch: Partial<ProcessingMailConfig>,
  ownerAdvisorId?: number | null
): Promise<ProcessingMailConfig> {
  const key = getMailSettingsKey(ownerAdvisorId);
  const current = await getProcessingMailConfig(ownerAdvisorId);
  const next: ProcessingMailConfig = {
    email: (patch.email ?? current.email).trim().toLowerCase(),
    appPassword:
      patch.appPassword !== undefined
        ? patch.appPassword.replace(/\s+/g, "")
        : current.appPassword,
    lastSyncedUid:
      patch.lastSyncedUid !== undefined ? patch.lastSyncedUid : current.lastSyncedUid,
    lastSyncedAt:
      patch.lastSyncedAt !== undefined ? patch.lastSyncedAt : current.lastSyncedAt,
    lastSyncSummary:
      patch.lastSyncSummary !== undefined
        ? patch.lastSyncSummary
        : current.lastSyncSummary,
  };

  await db
    .insert(crmSettings)
    .values({
      key,
      value: next as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: crmSettings.key,
      set: {
        value: next as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });

  return next;
}

export async function sendProcessingEmail(params: {
  to: string[];
  subject: string;
  text: string;
  html: string;
  ownerAdvisorId?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  let config = await getProcessingMailConfig(params.ownerAdvisorId);
  if ((!config.email || !config.appPassword) && params.ownerAdvisorId) {
    // Fallback to legacy shared config only if owner hasn't configured their own mailbox yet
    config = await getProcessingMailConfig(null);
  }
  if (!config.email || !config.appPassword) {
    return {
      ok: false,
      error:
        "Gmail not configured yet. Add the Google Workspace App Password in Processing -> Email Sync.",
    };
  }

  const recipients = Array.from(
    new Set(params.to.map((e) => e.trim().toLowerCase()).filter(Boolean))
  );
  if (recipients.length === 0) {
    return { ok: false, error: "No recipient email addresses." };
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: config.email,
      pass: config.appPassword,
    },
  });

  try {
    await transporter.sendMail({
      from: `"Millennium Processing CRM" <${config.email}>`,
      to: recipients.join(", "),
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send email via Gmail SMTP.",
    };
  }
}

function deriveNameFromEmail(email: string, displayName?: string): string {
  const cleanName = (displayName || "").replace(/["<>]/g, "").trim();
  if (cleanName && cleanName.toLowerCase() !== email.toLowerCase()) {
    return cleanName;
  }
  const local = email.split("@")[0] || "Contact";
  return local
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export interface SyncSentMailResult {
  ok: boolean;
  scannedMessages: number;
  contactsCreated: number;
  emailsLogged: number;
  error?: string;
}

const sentMailSyncInFlight = new Map<number, Promise<SyncSentMailResult>>();

/**
 * Connects to Gmail IMAP `[Gmail]/Sent Mail` for a specific Processing mailbox owner,
 * reads ONLY lightweight headers (envelope + uid — no attachments), auto-adds any new external
 * recipient as a Processing Contact owned by that user, and logs the sent email in their timeline.
 */
export async function syncSentMailContacts(
  ownerAdvisorId?: number | null
): Promise<SyncSentMailResult> {
  const lockKey = ownerAdvisorId && ownerAdvisorId > 0 ? ownerAdvisorId : 0;
  const existing = sentMailSyncInFlight.get(lockKey);
  if (existing) return existing;

  const promise = runSyncSentMailContacts(ownerAdvisorId ?? null).finally(() => {
    sentMailSyncInFlight.delete(lockKey);
  });
  sentMailSyncInFlight.set(lockKey, promise);
  return promise;
}

async function runSyncSentMailContacts(
  ownerAdvisorId: number | null
): Promise<SyncSentMailResult> {
  const config = await getProcessingMailConfig(ownerAdvisorId);
  if (!config.email || !config.appPassword) {
    return {
      ok: false,
      scannedMessages: 0,
      contactsCreated: 0,
      emailsLogged: 0,
      error:
        "Gmail not configured yet. Add your Google Workspace App Password in Processing -> Email Sync.",
    };
  }

  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: {
      user: config.email,
      pass: config.appPassword,
    },
    logger: false,
  });

  let scannedMessages = 0;
  let contactsCreated = 0;
  let emailsLogged = 0;
  let highestUid = config.lastSyncedUid;

  try {
    await client.connect();

    const mailboxes = await client.list();
    const sentBox =
      mailboxes.find((m) => m.specialUse === "\\Sent") ||
      mailboxes.find((m) => /sent/i.test(m.path));

    if (!sentBox) {
      throw new Error("Could not locate Gmail Sent Mail folder.");
    }

    const lock = await client.getMailboxLock(sentBox.path);
    try {
      const mailboxStatus = client.mailbox;
      const totalExists =
        mailboxStatus && typeof mailboxStatus !== "boolean"
          ? mailboxStatus.exists
          : 0;

      if (totalExists > 0) {
        const range =
          config.lastSyncedUid > 0
            ? `${config.lastSyncedUid + 1}:*`
            : `${Math.max(1, totalExists - 59)}:*`;

        const useUid = config.lastSyncedUid > 0;

        for await (const msg of client.fetch(
          range,
          { uid: true, envelope: true },
          useUid ? { uid: true } : undefined
        )) {
          if (msg.uid <= config.lastSyncedUid) continue;
          if (msg.uid > highestUid) highestUid = msg.uid;
          scannedMessages += 1;

          const env = msg.envelope;
          if (!env) continue;
          const sentAt = env.date ? new Date(env.date) : new Date();
          const subject = (env.subject || "(No subject)").trim();
          const rawMsgId = (env.messageId || `imap-uid-${msg.uid}`).trim();

          const allRecipients = [...(env.to ?? []), ...(env.cc ?? [])];
          const seenEmails = new Set<string>();

          for (const rec of allRecipients) {
            const addr = (rec.address || "").trim().toLowerCase();
            if (!addr || !addr.includes("@") || seenEmails.has(addr)) continue;
            seenEmails.add(addr);

            if (
              addr.endsWith(`@${INTERNAL_DOMAIN}`) ||
              /^(no-?reply|mailer-daemon|postmaster)@/i.test(addr)
            ) {
              continue;
            }

            const fullName = deriveNameFromEmail(addr, rec.name);

            // Upsert contact strictly within THIS mailbox owner's workspace
            const ownerCond = ownerAdvisorId
              ? eq(processingContacts.ownerAdvisorId, ownerAdvisorId)
              : isNull(processingContacts.ownerAdvisorId);

            const [existing] = await db
              .select({ id: processingContacts.id })
              .from(processingContacts)
              .where(and(eq(processingContacts.email, addr), ownerCond))
              .limit(1);

            let contactId: number;
            if (existing) {
              contactId = existing.id;
              await db
                .update(processingContacts)
                .set({
                  lastEmailedAt: sentAt,
                  updatedAt: new Date(),
                })
                .where(eq(processingContacts.id, contactId));
            } else {
              const [created] = await db
                .insert(processingContacts)
                .values({
                  ownerAdvisorId,
                  fullName,
                  email: addr,
                  source: "EMAIL_SYNC",
                  status: "NEW",
                  lastEmailedAt: sentAt,
                })
                .returning({ id: processingContacts.id });
              contactId = created.id;
              contactsCreated += 1;
            }

            const uniqueActMsgId = `${ownerAdvisorId ?? 0}::${rawMsgId}::${addr}`;
            const inserted = await db
              .insert(processingActivities)
              .values({
                contactId,
                advisorId: ownerAdvisorId,
                type: "EMAIL_SENT",
                subject,
                body: `Sent email from ${config.email}: "${subject}"`,
                messageId: uniqueActMsgId,
                createdAt: sentAt,
              })
              .onConflictDoNothing()
              .returning({ id: processingActivities.id });

            if (inserted.length > 0) {
              emailsLogged += 1;
            }
          }
        }
      }
    } finally {
      lock.release();
    }

    await client.logout();

    const nowIso = new Date().toISOString();
    const summary =
      contactsCreated > 0 || emailsLogged > 0
        ? `Synced ${scannedMessages} sent email(s): ${contactsCreated} new contact(s), ${emailsLogged} email(s) logged.`
        : `Checked Sent Mail — up to date (${scannedMessages} new message(s)).`;

    await saveProcessingMailConfig(
      {
        lastSyncedUid: highestUid,
        lastSyncedAt: nowIso,
        lastSyncSummary: summary,
      },
      ownerAdvisorId
    );

    return { ok: true, scannedMessages, contactsCreated, emailsLogged };
  } catch (err) {
    try {
      await client.logout();
    } catch {}
    return {
      ok: false,
      scannedMessages,
      contactsCreated,
      emailsLogged,
      error: err instanceof Error ? err.message : "IMAP sync failed.",
    };
  }
}

/**
 * Syncs every active Processing (`ops`) team member's individually configured mailbox.
 */
export async function syncAllProcessingMailboxes(): Promise<{
  syncedCount: number;
  results: Array<{
    advisorId: number;
    name: string;
    email: string;
    ok: boolean;
    contactsCreated?: number;
    emailsLogged?: number;
    error?: string;
  }>;
}> {
  const opsUsers = await db
    .select({
      id: advisors.id,
      name: advisors.name,
      email: advisors.email,
    })
    .from(advisors)
    .where(and(eq(advisors.role, "ops"), eq(advisors.active, true)));

  const results: Array<{
    advisorId: number;
    name: string;
    email: string;
    ok: boolean;
    contactsCreated?: number;
    emailsLogged?: number;
    error?: string;
  }> = [];

  for (const user of opsUsers) {
    const cfg = await getProcessingMailConfig(user.id);
    if (!cfg.email || !cfg.appPassword) continue;
    const res = await syncSentMailContacts(user.id);
    results.push({
      advisorId: user.id,
      name: user.name,
      email: cfg.email,
      ok: res.ok,
      contactsCreated: res.contactsCreated,
      emailsLogged: res.emailsLogged,
      error: res.error,
    });
  }

  return { syncedCount: results.length, results };
}

let remindersInFlight: Promise<{
  checked: number;
  sent: number;
  errors: string[];
}> | null = null;

/**
 * Checks pending Processing tasks whose deadline is within the next 30 minutes (or already overdue)
 * and haven't had a reminder email sent yet, then emails the assignee(s).
 */
export async function processDueTaskReminders(): Promise<{
  checked: number;
  sent: number;
  errors: string[];
}> {
  if (remindersInFlight) return remindersInFlight;
  remindersInFlight = runProcessDueTaskReminders().finally(() => {
    remindersInFlight = null;
  });
  return remindersInFlight;
}

async function runProcessDueTaskReminders(): Promise<{
  checked: number;
  sent: number;
  errors: string[];
}> {
  const cutoff = new Date(Date.now() + 30 * 60_000);
  const dueTasks = await db
    .select({
      id: processingTasks.id,
      title: processingTasks.title,
      description: processingTasks.description,
      deadlineAt: processingTasks.deadlineAt,
      assignedToAdvisorId: processingTasks.assignedToAdvisorId,
      createdByAdvisorId: processingTasks.createdByAdvisorId,
      notifyEmails: processingTasks.notifyEmails,
      contactId: processingTasks.contactId,
      contactName: processingContacts.fullName,
      contactEmail: processingContacts.email,
      contactOwnerAdvisorId: processingContacts.ownerAdvisorId,
    })
    .from(processingTasks)
    .leftJoin(
      processingContacts,
      eq(processingTasks.contactId, processingContacts.id)
    )
    .where(
      and(
        eq(processingTasks.status, "PENDING"),
        isNull(processingTasks.reminderSentAt),
        lte(processingTasks.deadlineAt, cutoff)
      )
    )
    .limit(50);

  if (dueTasks.length === 0) {
    return { checked: 0, sent: 0, errors: [] };
  }

  const allTeam = await db
    .select({
      id: advisors.id,
      name: advisors.name,
      email: advisors.email,
      role: advisors.role,
      active: advisors.active,
    })
    .from(advisors);

  const opsEmails = allTeam
    .filter((a) => a.role === "ops" && a.active && a.email)
    .map((a) => a.email);
  const advisorMap = new Map(allTeam.map((a) => [a.id, a]));
  let sent = 0;
  const errors: string[] = [];

  for (const task of dueTasks) {
    const ownerId =
      task.contactOwnerAdvisorId ??
      task.assignedToAdvisorId ??
      task.createdByAdvisorId ??
      null;

    // Always notify BOTH active ops accounts (processing@ & processofficer@) by default
    const recipients: string[] = [...opsEmails];
    if (task.assignedToAdvisorId) {
      const adv = advisorMap.get(task.assignedToAdvisorId);
      if (adv?.email) recipients.push(adv.email);
    }
    if (task.notifyEmails.trim()) {
      recipients.push(
        ...task.notifyEmails
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean)
      );
    }

    const dubaiDeadline = task.deadlineAt.toLocaleString("en-GB", {
      timeZone: "Asia/Dubai",
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    const contactLine = task.contactName
      ? `Applicant / Contact: ${task.contactName} (${task.contactEmail || ""})`
      : "";

    const subject = `⏰ Task Deadline Reminder: ${task.title}`;
    const text = [
      `Processing Task Reminder`,
      ``,
      `Task: ${task.title}`,
      `Deadline: ${dubaiDeadline} (Dubai time)`,
      contactLine,
      task.description ? `Notes: ${task.description}` : "",
      ``,
      `Open the Processing Hub in Millennium CRM to mark it complete.`,
    ]
      .filter(Boolean)
      .join("\n");

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; color: #181817;">
        <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #2563eb;">Millennium Processing CRM</div>
        <h2 style="margin: 8px 0 12px; font-size: 18px;">${task.title}</h2>
        <p style="margin: 0 0 8px; font-size: 14px;"><strong>Deadline:</strong> ${dubaiDeadline} (Dubai time)</p>
        ${
          task.contactName
            ? `<p style="margin: 0 0 8px; font-size: 14px;"><strong>Contact:</strong> ${task.contactName} ${
                task.contactEmail ? `(&lt;${task.contactEmail}&gt;)` : ""
              }</p>`
            : ""
        }
        ${
          task.description
            ? `<div style="margin: 14px 0; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 13.5px; white-space: pre-wrap;">${task.description}</div>`
            : ""
        }
        <p style="margin: 16px 0 0; font-size: 12.5px; color: #64748b;">Open the Processing Hub in Millennium CRM to complete or reschedule this task.</p>
      </div>
    `;

    const res = await sendProcessingEmail({
      to: recipients,
      subject,
      text,
      html,
      ownerAdvisorId: ownerId,
    });

    if (res.ok) {
      await db
        .update(processingTasks)
        .set({ reminderSentAt: new Date(), updatedAt: new Date() })
        .where(eq(processingTasks.id, task.id));
      sent += 1;
    } else if (res.error) {
      errors.push(`Task #${task.id}: ${res.error}`);
    }
  }

  return { checked: dueTasks.length, sent, errors };
}
