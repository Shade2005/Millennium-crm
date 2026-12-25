import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type {
  ActivityDirection,
  ActivityType,
  DocumentStatus,
  LeadSource,
  PaymentInstallmentStatus,
  ServiceKey,
} from "@/lib/domain";

export const advisors = pgTable("advisors", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"admin" | "advisor" | "ops">().notNull().default("advisor"),
  title: text("title").notNull().default("Mobility Advisor"),
  languages: jsonb("languages").$type<string[]>().notNull().default(["English"]),
  services: jsonb("services")
    .$type<ServiceKey[]>()
    .notNull()
    .default(["STUDY", "WORK", "IMMIGRATION", "VISIT"]),
  avatarColor: text("avatar_color").notNull().default("#181817"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  channel: text("channel")
    .$type<"META_AD" | "WHATSAPP_AD" | "IG_REEL_DM" | "REFERRAL" | "WALK_IN">()
    .notNull()
    .default("META_AD"),
  service: text("service").$type<ServiceKey>().notNull(),
  corridor: text("corridor").notNull().default("UAE -> GBL"),
  language: text("language").notNull().default("English"),
  spendAed: doublePrecision("spend_aed").notNull().default(0),
  resultsCount: integer("results_count").notNull().default(0),
  impressions: integer("impressions").notNull().default(0),
  reach: integer("reach").notNull().default(0),
  periodLabel: text("period_label").notNull().default("Oct 31 - Nov 29, 2026"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull(),
  whatsapp: text("whatsapp").notNull(),
  email: text("email").notNull().default(""),
  service: text("service").$type<ServiceKey>().notNull(),
  stage: text("stage").notNull().default("New Lead"),
  source: text("source").$type<LeadSource>().notNull().default("WHATSAPP"),
  campaignId: integer("campaign_id").references(() => campaigns.id, {
    onDelete: "set null",
  }),
  campaignName: text("campaign_name").notNull().default("Direct WhatsApp"),
  corridor: text("corridor").notNull().default("UAE -> GBL"),
  language: text("language").notNull().default("English"),
  assignedAdvisorId: integer("assigned_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  dealValueAed: integer("deal_value_aed").notNull().default(0),
  retainerPaidAed: integer("retainer_paid_aed").notNull().default(0),
  notes: text("notes").notNull().default(""),
  firstContactedAt: timestamp("first_contacted_at", { withTimezone: true }),
  nextFollowupAt: timestamp("next_followup_at", { withTimezone: true }),
  autoAssignAt: timestamp("auto_assign_at", { withTimezone: true }),
  approvalStatus: text("approval_status")
    .$type<"APPROVED" | "PENDING_APPROVAL">()
    .notNull()
    .default("APPROVED"),
  createdByAdvisorId: integer("created_by_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leadDocuments = pgTable("lead_documents", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  required: boolean("required").notNull().default(true),
  status: text("status").$type<DocumentStatus>().notNull().default("MISSING"),
  expiryDate: text("expiry_date"),
  notes: text("notes").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  advisorId: integer("advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  type: text("type").$type<ActivityType>().notNull().default("NOTE"),
  direction: text("direction").$type<ActivityDirection>().notNull().default("INTERNAL"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const routingRules = pgTable("routing_rules", {
  id: serial("id").primaryKey(),
  service: text("service").notNull().default("ANY"),
  language: text("language").notNull().default("ANY"),
  advisorId: integer("advisor_id")
    .notNull()
    .references(() => advisors.id, { onDelete: "cascade" }),
  priority: integer("priority").notNull().default(10),
  active: boolean("active").notNull().default(true),
});

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  advisorId: integer("advisor_id")
    .notNull()
    .references(() => advisors.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const crmSettings = pgTable("crm_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leadPaymentInstallments = pgTable("lead_payment_installments", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  installmentNumber: integer("installment_number").notNull(),
  label: text("label").notNull(),
  amountAed: integer("amount_aed").notNull().default(0),
  dueDate: text("due_date"),
  status: text("status")
    .$type<PaymentInstallmentStatus>()
    .notNull()
    .default("PENDING"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  paymentMode: text("payment_mode").notNull().default(""),
  reference: text("reference").notNull().default(""),
  markedByAdvisorId: integer("marked_by_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Processing Team Workspace (Ops role + Admins)
// ---------------------------------------------------------------------------

export type ProcessingContactStatus =
  | "NEW"
  | "IN_PROGRESS"
  | "DOCS_PENDING"
  | "SUBMITTED"
  | "APPROVED"
  | "CLOSED";

export type ProcessingContactSource = "MANUAL" | "EMAIL_SYNC" | "SALES_HANDOVER";

export type ProcessingTaskStatus = "PENDING" | "COMPLETED";

export type ProcessingActivityType =
  | "NOTE"
  | "EMAIL_SENT"
  | "DOCUMENT"
  | "TASK"
  | "SYSTEM";

export const processingContacts = pgTable("processing_contacts", {
  id: serial("id").primaryKey(),
  ownerAdvisorId: integer("owner_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  applicationType: text("application_type").notNull().default("OTHER"),
  country: text("country").notNull().default(""),
  status: text("status")
    .$type<ProcessingContactStatus>()
    .notNull()
    .default("NEW"),
  source: text("source")
    .$type<ProcessingContactSource>()
    .notNull()
    .default("MANUAL"),
  notes: text("notes").notNull().default(""),
  lastEmailedAt: timestamp("last_emailed_at", { withTimezone: true }),
  createdByAdvisorId: integer("created_by_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const processingTasks = pgTable("processing_tasks", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").references(() => processingContacts.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }).notNull(),
  status: text("status")
    .$type<ProcessingTaskStatus>()
    .notNull()
    .default("PENDING"),
  assignedToAdvisorId: integer("assigned_to_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  notifyEmails: text("notify_emails").notNull().default(""),
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdByAdvisorId: integer("created_by_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const processingDocuments = pgTable("processing_documents", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id")
    .notNull()
    .references(() => processingContacts.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  status: text("status").$type<DocumentStatus>().notNull().default("PENDING"),
  expiryDate: text("expiry_date"),
  fileName: text("file_name").notNull().default(""),
  filePath: text("file_path").notNull().default(""),
  fileSizeBytes: integer("file_size_bytes").notNull().default(0),
  mimeType: text("mime_type").notNull().default(""),
  uploadedByAdvisorId: integer("uploaded_by_advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const processingActivities = pgTable("processing_activities", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id")
    .notNull()
    .references(() => processingContacts.id, { onDelete: "cascade" }),
  advisorId: integer("advisor_id").references(() => advisors.id, {
    onDelete: "set null",
  }),
  type: text("type")
    .$type<ProcessingActivityType>()
    .notNull()
    .default("NOTE"),
  subject: text("subject").notNull().default(""),
  body: text("body").notNull(),
  messageId: text("message_id").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
