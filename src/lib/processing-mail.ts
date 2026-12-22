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

const MAIL_SETTINGS_KEY = "processing_mail_config";
const DEFAULT_PROCESSING_EMAIL = "processofficer@millenniumadvisoryservices.com";
const INTERNAL_DOMAIN = "millenniumadvisoryservices.com";

export interface ProcessingMailConfig {
  email: string;
  appPassword: string;
  lastSyncedUid: number;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
}

export async function getProcessingMailConfig(): Promise<ProcessingMailConfig> {
  const [row] = await db
    .select()
    .from(crmSettings)
    .where(eq(crmSettings.key, MAIL_SETTINGS_KEY))
    .limit(1);

  const val = (row?.value ?? {}) as Partial<ProcessingMailConfig>;
  return {
    email:
      (val.email || process.env.PROCESSING_GMAIL_USER || DEFAULT_PROCESSING_EMAIL)
        .trim()
        .toLowerCase(),
    appPassword: (
      val.appPassword ||
      process.env.PROCESSING_GMAIL_APP_PASSWORD ||
      ""
    ).replace(/\s+/g, ""),
    lastSyncedUid: typeof val.lastSyncedUid === "number" ? val.lastSyncedUid : 0,
    lastSyncedAt: typeof val.lastSyncedAt === "string" ? val.lastSyncedAt : null,
    lastSyncSummary:
      typeof val.lastSyncSummary === "string" ? val.lastSyncSummary : "",
  };
}

export async function saveProcessingMailConfig(
  patch: Partial<ProcessingMailConfig>
): Promise<ProcessingMailConfig> {
  const current = await getProcessingMailConfig();
  const nextEmail = (patch.email ?? current.email).trim().toLowerCase();
  const emailChanged = nextEmail !== current.email;
  const next: ProcessingMailConfig = {
    email: nextEmail,
    appPassword:
      patch.appPassword !== undefined
        ? patch.appPassword.replace(/\s+/g, "")
        : current.appPassword,
    lastSyncedUid:
      patch.lastSyncedUid !== undefined
        ? patch.lastSyncedUid
        : emailChanged
        ? 0
        : current.lastSyncedUid,
    lastSyncedAt:
      patch.lastSyncedAt !== undefined
        ? patch.lastSyncedAt
        : emailChanged
        ? null
        : current.lastSyncedAt,
    lastSyncSummary:
      patch.lastSyncSummary !== undefined
        ? patch.lastSyncSummary
        : emailChanged
        ? ""
        : current.lastSyncSummary,
  };

  await db
    .insert(crmSettings)
    .values({
      key: MAIL_SETTINGS_KEY,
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
}): Promise<{ ok: boolean; error?: string }> {
  const config = await getProcessingMailConfig();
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

let sentMailSyncInFlight: Promise<SyncSentMailResult> | null = null;

/**
 * Connects to Gmail IMAP `[Gmail]/Sent Mail` for processing@millenniumadvisoryservices.com,
 * reads ONLY lightweight headers (envelope + uid — no attachments), auto-adds any new external
 * recipient as a Processing Contact, and logs the sent email in their timeline.
 */
export async function syncSentMailContacts(): Promise<SyncSentMailResult> {
  if (sentMailSyncInFlight) {
    return sentMailSyncInFlight;
  }

  sentMailSyncInFlight = runSyncSentMailContacts().finally(() => {
    sentMailSyncInFlight = null;
  });

  return sentMailSyncInFlight;
}

async function runSyncSentMailContacts(): Promise<SyncSentMailResult> {
  const config = await getProcessingMailConfig();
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

    // Find the Sent mailbox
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
        // First sync: fetch last 60 sent messages; subsequent syncs: only uid > lastSyncedUid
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

            // Skip internal company emails & automated no-reply addresses
            if (
              addr.endsWith(`@${INTERNAL_DOMAIN}`) ||
              /^(no-?reply|mailer-daemon|postmaster)@/i.test(addr)
            ) {
              continue;
            }

            const fullName = deriveNameFromEmail(addr, rec.name);

            // Upsert contact by email
            const [existing] = await db
              .select({ id: processingContacts.id })
              .from(processingContacts)
              .where(eq(processingContacts.email, addr))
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

            // Log sent email in contact timeline (deduped per contact+messageId)
            const uniqueActMsgId = `${rawMsgId}::${addr}`;
            const inserted = await db
              .insert(processingActivities)
              .values({
                contactId,
                advisorId: null,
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

    await saveProcessingMailConfig({
      lastSyncedUid: highestUid,
      lastSyncedAt: nowIso,
      lastSyncSummary: summary,
    });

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
 * Checks pending Processing tasks whose deadline is within the next 30 minutes (or already overdue)
 * and haven't had a reminder email sent yet, then emails the assignee(s).
 */
export async function processDueTaskReminders(): Promise<{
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
      notifyEmails: processingTasks.notifyEmails,
      contactId: processingTasks.contactId,
      contactName: processingContacts.fullName,
      contactEmail: processingContacts.email,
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

  const advisorMap = new Map(allTeam.map((a) => [a.id, a]));
  const opsEmails = allTeam
    .filter((a) => a.role === "ops" && a.active)
    .map((a) => a.email);
  const mailConfig = await getProcessingMailConfig();

  let sent = 0;
  const errors: string[] = [];

  for (const task of dueTasks) {
    const recipients: string[] = [];
    if (task.notifyEmails.trim()) {
      recipients.push(
        ...task.notifyEmails
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean)
      );
    }
    if (task.assignedToAdvisorId) {
      const adv = advisorMap.get(task.assignedToAdvisorId);
      if (adv?.email) recipients.push(adv.email);
    } else if (opsEmails.length > 0) {
      recipients.push(...opsEmails);
    }
    // Always include the shared processing mailbox as fallback if no ops emails exist yet
    if (recipients.length === 0 && mailConfig.email) {
      recipients.push(mailConfig.email);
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
