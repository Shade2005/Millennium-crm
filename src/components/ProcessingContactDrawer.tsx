"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  Mail,
  Phone,
  FileText,
  Upload,
  Download,
  Trash2,
  CheckSquare,
  Check,
  Clock,
  Plus,
  StickyNote,
  Bell,
  HardDrive,
  Pencil,
} from "lucide-react";
import { SelectDropdown } from "@/components/SelectDropdown";
import { DateTimePicker } from "@/components/DateTimePicker";
import { useToast } from "@/components/ToastProvider";
import { useDialogLightDismiss } from "@/lib/validation";
import {
  DOCUMENT_STATUS_OPTIONS,
  normalizeDocumentStatus,
  type CanonicalDocumentStatus,
} from "@/lib/domain";

export interface ProcessingContactRow {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  applicationType: string;
  country: string;
  status: string;
  source: string;
  notes: string;
  lastEmailedAt: string | null;
  createdAt: string;
  updatedAt: string;
  docCount?: number;
  verifiedDocCount?: number;
  pendingTaskCount?: number;
}

export interface ProcessingDocRow {
  id: number;
  contactId: number;
  contactName?: string;
  contactEmail?: string;
  label: string;
  status: string;
  expiryDate: string | null;
  fileName: string;
  filePath: string;
  fileSizeBytes: number;
  mimeType: string;
  uploadedByName?: string | null;
  createdAt: string;
}

export interface ProcessingTaskRow {
  id: number;
  contactId: number | null;
  contactName?: string | null;
  contactEmail?: string | null;
  title: string;
  description: string;
  deadlineAt: string;
  status: "PENDING" | "COMPLETED";
  assignedToAdvisorId: number | null;
  assignedToName?: string | null;
  assignedToColor?: string | null;
  notifyEmails: string;
  reminderSentAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

interface ProcessingActivityRow {
  id: number;
  contactId: number;
  advisorName: string | null;
  type: string;
  subject: string;
  body: string;
  createdAt: string;
}

export interface ProcessingTeamMember {
  id: number;
  name: string;
  email: string;
  role: string;
  avatarColor: string;
}

export const CONTACT_STATUS_OPTIONS = [
  { value: "NEW", label: "New", dotColor: "#2563eb" },
  { value: "IN_PROGRESS", label: "In Progress", dotColor: "#7c3aed" },
  { value: "DOCS_PENDING", label: "Docs Pending", dotColor: "#d97706" },
  { value: "SUBMITTED", label: "Submitted", dotColor: "#0284c7" },
  { value: "APPROVED", label: "Approved", dotColor: "#15803d" },
  { value: "CLOSED", label: "Closed", dotColor: "#64748b" },
];

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDubaiShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface ProcessingContactDrawerProps {
  contactId: number | null;
  teamMembers: ProcessingTeamMember[];
  initialTab?: "overview" | "documents" | "tasks";
  onClose: () => void;
  onUpdated: () => void;
}

export function ProcessingContactDrawer({
  contactId,
  teamMembers,
  initialTab = "overview",
  onClose,
  onUpdated,
}: ProcessingContactDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = contactId !== null;
  useDialogLightDismiss(dialogRef, open, onClose);
  const { toast } = useToast();

  const [tab, setTab] = useState<"overview" | "documents" | "tasks">("overview");
  const [loading, setLoading] = useState(false);
  const [contact, setContact] = useState<ProcessingContactRow | null>(null);
  const [documents, setDocuments] = useState<ProcessingDocRow[]>([]);
  const [tasks, setTasks] = useState<ProcessingTaskRow[]>([]);
  const [activities, setActivities] = useState<ProcessingActivityRow[]>([]);

  // Note state
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Document upload state
  const [docLabel, setDocLabel] = useState("");
  const [docStatus, setDocStatus] = useState<CanonicalDocumentStatus>("RECEIVED");
  const [docExpiry, setDocExpiry] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [replacingDocId, setReplacingDocId] = useState<number | null>(null);
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [editingDocLabel, setEditingDocLabel] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Quick task state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDeadline, setTaskDeadline] = useState<string | null>(null);
  const [taskAssigneeId, setTaskAssigneeId] = useState<string>("");
  const [taskDesc, setTaskDesc] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [deletingContact, setDeletingContact] = useState(false);

  const loadDetail = useCallback(async (id: number, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/processing/contacts/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setContact(data.contact);
      setDocuments(data.documents ?? []);
      setTasks(data.tasks ?? []);
      setActivities(data.activities ?? []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (contactId !== null) {
      setTab(initialTab);
      setNoteBody("");
      setDocLabel("");
      setDocFile(null);
      setDocExpiry("");
      setEditingDocId(null);
      setTaskTitle("");
      setTaskDeadline(null);
      setTaskDesc("");
      loadDetail(contactId);
    } else {
      setContact(null);
    }
  }, [contactId, initialTab, loadDetail]);

  async function patchContact(updates: Record<string, unknown>, message?: string) {
    if (!contact) return;
    const res = await fetch(`/api/processing/contacts/${contact.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      toast({ message: "Could not save contact update", tone: "danger" });
      return;
    }
    if (message) toast({ message, tone: "success" });
    await loadDetail(contact.id, true);
    onUpdated();
  }

  async function handleAddNote() {
    if (!contact || !noteBody.trim() || savingNote) return;
    setSavingNote(true);
    try {
      await patchContact({ addNote: noteBody.trim() }, "Note saved");
      setNoteBody("");
    } finally {
      setSavingNote(false);
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!contact || uploadingDoc) return;
    if (!docLabel.trim() && !docFile) {
      toast({ message: "Enter a document name or select a file.", tone: "danger" });
      return;
    }
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.set("contactId", String(contact.id));
      fd.set("label", docLabel.trim() || docFile?.name.replace(/\.[^.]+$/, "") || "Document");
      fd.set("status", docStatus);
      if (docExpiry) fd.set("expiryDate", docExpiry);
      if (docFile) fd.set("file", docFile);

      const res = await fetch("/api/processing/documents", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Upload failed", tone: "danger" });
        return;
      }
      setDocLabel("");
      setDocExpiry("");
      setDocFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast({
        message: docFile ? `Uploaded "${docFile.name}"` : "Document added to tracker",
        tone: "success",
      });
      await loadDetail(contact.id, true);
      onUpdated();
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleDownloadDoc(doc: ProcessingDocRow) {
    const res = await fetch(`/api/processing/documents?downloadId=${doc.id}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      toast({ message: data.error || "Could not open file", tone: "danger" });
      return;
    }
    window.open(data.url, "_blank", "noopener,noreferrer");
  }

  async function handleUpdateDoc(docId: number, patch: Record<string, unknown>, msg?: string) {
    const res = await fetch("/api/processing/documents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: docId, ...patch }),
    });
    if (!res.ok) {
      toast({ message: "Could not update document", tone: "danger" });
      return;
    }
    if (msg) toast({ message: msg, tone: "success" });
    if (contact) await loadDetail(contact.id, true);
    onUpdated();
  }

  async function handleReplaceDocFile(docId: number, file: File) {
    setReplacingDocId(docId);
    try {
      const fd = new FormData();
      fd.set("documentId", String(docId));
      fd.set("file", file);
      const res = await fetch("/api/processing/documents", {
        method: "PATCH",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not upload file", tone: "danger" });
        return;
      }
      toast({ message: `Attached "${file.name}"`, tone: "success" });
      if (contact) await loadDetail(contact.id, true);
      onUpdated();
    } finally {
      setReplacingDocId(null);
    }
  }

  async function handleDeleteDoc(docId: number, fileOnly: boolean) {
    const res = await fetch(
      `/api/processing/documents?documentId=${docId}${fileOnly ? "&fileOnly=1" : ""}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast({ message: "Could not delete document", tone: "danger" });
      return;
    }
    toast({
      message: fileOnly ? "File deleted from storage (record kept)" : "Document removed",
      tone: "default",
    });
    if (contact) await loadDetail(contact.id, true);
    onUpdated();
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!contact || !taskTitle.trim() || !taskDeadline || savingTask) return;
    setSavingTask(true);
    try {
      const res = await fetch("/api/processing/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: contact.id,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          deadlineAt: taskDeadline,
          assignedToAdvisorId: taskAssigneeId ? Number(taskAssigneeId) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not create task", tone: "danger" });
        return;
      }
      setTaskTitle("");
      setTaskDeadline(null);
      setTaskDesc("");
      toast({ message: "Task created — email reminder scheduled", tone: "success" });
      await loadDetail(contact.id, true);
      onUpdated();
    } finally {
      setSavingTask(false);
    }
  }

  async function handleToggleTask(task: ProcessingTaskRow) {
    const nextStatus = task.status === "COMPLETED" ? "PENDING" : "COMPLETED";
    const res = await fetch(`/api/processing/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast({ message: "Could not update task", tone: "danger" });
      return;
    }
    toast({
      message: nextStatus === "COMPLETED" ? `Completed "${task.title}"` : `Reopened "${task.title}"`,
      tone: "success",
    });
    if (contact) await loadDetail(contact.id, true);
    onUpdated();
  }

  async function handleDeleteContact() {
    if (!contact || deletingContact) return;
    const confirmed = window.confirm(
      `Delete "${contact.fullName}"? This will permanently remove the contact along with its uploaded documents, tasks, and notes.`
    );
    if (!confirmed) return;

    setDeletingContact(true);
    try {
      const res = await fetch(`/api/processing/contacts/${contact.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast({ message: "Could not delete contact", tone: "danger" });
        return;
      }
      toast({ message: `Deleted ${contact.fullName}`, tone: "success" });
      onUpdated();
      onClose();
    } finally {
      setDeletingContact(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-label="Processing contact details"
      className="drawer-dialog ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(580px,100vw)] border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      {!contact || loading ? (
        <div className="flex h-full items-center justify-center text-[13.5px] text-[var(--text-muted)]">
          Loading contact...
        </div>
      ) : (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="border-b border-[var(--border-hairline)] px-6 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
                    {contact.fullName}
                  </h2>
                  {contact.source === "EMAIL_SYNC" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      <Mail className="h-3 w-3" strokeWidth={1.7} />
                      Auto-added from Sent Mail
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-secondary)]">
                  <a
                    href={`mailto:${contact.email}`}
                    className="inline-flex items-center gap-1 hover:text-[var(--brand-blue)]"
                  >
                    <Mail className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {contact.email}
                  </a>
                  {contact.phone && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      {contact.phone}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={deletingContact}
                  onClick={handleDeleteContact}
                  aria-label="Delete contact"
                  title="Delete contact"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-50 hover:text-[var(--status-danger)] disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close contact drawer"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.6} />
                </button>
              </div>
            </div>

            {/* Segmented tabs */}
            <div className="mt-4 flex gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "documents", label: `Documents (${documents.length})` },
                  {
                    id: "tasks",
                    label: `Tasks (${tasks.filter((t) => t.status === "PENDING").length})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex-1 rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    tab === t.id
                      ? "bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {tab === "overview" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-band)] p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Processing status
                    </label>
                    <SelectDropdown
                      value={contact.status}
                      onChange={(val) => patchContact({ status: val }, "Status updated")}
                      ariaLabel="Processing status"
                      size="md"
                      fullWidth
                      options={CONTACT_STATUS_OPTIONS}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Phone
                    </label>
                    <input
                      key={`ph-${contact.id}-${contact.phone}`}
                      type="tel"
                      defaultValue={contact.phone}
                      placeholder="+971..."
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== contact.phone) patchContact({ phone: v }, "Phone saved");
                      }}
                      className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Application type
                    </label>
                    <input
                      key={`app-${contact.id}-${contact.applicationType}`}
                      type="text"
                      defaultValue={contact.applicationType}
                      placeholder="e.g. Work Permit, Study Visa"
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== contact.applicationType) {
                          patchContact({ applicationType: v }, "Application type saved");
                        }
                      }}
                      className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Destination country
                    </label>
                    <input
                      key={`cty-${contact.id}-${contact.country}`}
                      type="text"
                      defaultValue={contact.country}
                      placeholder="e.g. Poland, UK, Canada"
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== contact.country) patchContact({ country: v }, "Country saved");
                      }}
                      className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                    />
                  </div>
                </div>

                {/* Add Note */}
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                  <label className="block text-[13px] font-medium">Add processing note</label>
                  <textarea
                    rows={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Write application updates, embassy status, missing items, or client notes (no word limit)..."
                    className="min-h-[80px] w-full resize-y rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-[var(--bg-obsidian)]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingNote || !noteBody.trim()}
                      onClick={handleAddNote}
                      className="rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40"
                    >
                      {savingNote ? "Saving..." : "Save note"}
                    </button>
                  </div>
                </div>

                {/* Timeline */}
                <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Activity & Email History
                  </div>
                  {activities.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-subtle)] px-4 py-4 text-center text-[13px] text-[var(--text-muted)]">
                      No activity yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activities.map((act) => (
                        <div
                          key={act.id}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[13px]"
                        >
                          <div className="mb-1 flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                              {act.type === "EMAIL_SENT" ? (
                                <Mail className="h-3.5 w-3.5 text-blue-600" />
                              ) : act.type === "DOCUMENT" ? (
                                <FileText className="h-3.5 w-3.5 text-amber-600" />
                              ) : act.type === "TASK" ? (
                                <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <StickyNote className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {act.type === "EMAIL_SENT"
                                  ? "Sent Email"
                                  : act.advisorName || "Processing"}
                              </span>
                            </span>
                            <span className="tabular-nums">{formatDubaiShort(act.createdAt)}</span>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-[var(--text-primary)]">
                            {act.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "documents" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleUploadDoc}
                  className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-[13.5px] font-semibold">
                      Upload or track document
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Max 10 MB per file (Supabase Storage)
                    </span>
                  </div>

                  <input
                    type="text"
                    value={docLabel}
                    onChange={(e) => setDocLabel(e.target.value)}
                    placeholder="Document name (e.g. Passport Copy, Offer Letter, Visa Receipt)"
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11.5px] text-[var(--text-muted)]">
                        Status
                      </label>
                      <SelectDropdown
                        value={docStatus}
                        onChange={(v) => setDocStatus(v as CanonicalDocumentStatus)}
                        ariaLabel="Document status"
                        size="sm"
                        fullWidth
                        options={DOCUMENT_STATUS_OPTIONS}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] text-[var(--text-muted)]">
                        Expiry date (optional)
                      </label>
                      <DateTimePicker
                        mode="date"
                        size="sm"
                        value={docExpiry || null}
                        placeholder="Optional expiry"
                        onChange={(val) => setDocExpiry(val || "")}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--brand-blue)] hover:text-[var(--brand-blue)]">
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span className="max-w-[220px] truncate">
                        {docFile ? `${docFile.name} (${formatBytes(docFile.size)})` : "Attach PDF / Image (optional)"}
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          setDocFile(f);
                          if (f && !docLabel.trim()) {
                            setDocLabel(f.name.replace(/\.[^.]+$/, ""));
                          }
                        }}
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={uploadingDoc || (!docLabel.trim() && !docFile)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {uploadingDoc ? "Uploading..." : docFile ? "Upload & Save" : "Add Document"}
                    </button>
                  </div>
                </form>

                {documents.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] py-10 text-center text-[13px] text-[var(--text-muted)]">
                    No documents uploaded or tracked for {contact.fullName} yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {documents.map((doc) => {
                      const canonical = normalizeDocumentStatus(doc.status);
                      const isEditing = editingDocId === doc.id;
                      const isReplacing = replacingDocId === doc.id;
                      return (
                        <div
                          key={doc.id}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              {isEditing ? (
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const trimmed = editingDocLabel.trim();
                                    setEditingDocId(null);
                                    if (trimmed && trimmed !== doc.label) {
                                      await handleUpdateDoc(doc.id, { label: trimmed }, "Document renamed");
                                    }
                                  }}
                                  className="flex items-center gap-1.5"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingDocLabel}
                                    onChange={(e) => setEditingDocLabel(e.target.value)}
                                    onBlur={async () => {
                                      const trimmed = editingDocLabel.trim();
                                      setEditingDocId(null);
                                      if (trimmed && trimmed !== doc.label) {
                                        await handleUpdateDoc(doc.id, { label: trimmed }, "Document renamed");
                                      }
                                    }}
                                    className="w-full rounded-md border border-[var(--brand-blue)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[13px] font-semibold outline-none"
                                  />
                                </form>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                                  <span className="truncate text-[13.5px] font-semibold">
                                    {doc.label}
                                  </span>
                                  <button
                                    type="button"
                                    title="Rename document"
                                    onClick={() => {
                                      setEditingDocId(doc.id);
                                      setEditingDocLabel(doc.label);
                                    }}
                                    className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                                  >
                                    <Pencil className="h-3 w-3" strokeWidth={1.6} />
                                  </button>
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[var(--text-muted)]">
                                {doc.filePath ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadDoc(doc)}
                                    className="inline-flex items-center gap-1 font-medium text-[var(--brand-blue)] hover:underline"
                                  >
                                    <Download className="h-3 w-3" />
                                    {doc.fileName} ({formatBytes(doc.fileSizeBytes)})
                                  </button>
                                ) : (
                                  <span>No file attached</span>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <SelectDropdown
                                value={canonical}
                                onChange={(val) =>
                                  handleUpdateDoc(doc.id, { status: val }, "Status updated")
                                }
                                ariaLabel={`Status for ${doc.label}`}
                                size="xs"
                                align="right"
                                tone={
                                  canonical === "VERIFIED"
                                    ? "ok"
                                    : canonical === "RECEIVED" || canonical === "REQUESTED"
                                    ? "warn"
                                    : canonical === "REJECTED"
                                    ? "danger"
                                    : "default"
                                }
                                options={DOCUMENT_STATUS_OPTIONS}
                              />
                              {doc.filePath && (
                                <button
                                  type="button"
                                  title="Delete uploaded file to free Supabase Storage (keeps checklist item)"
                                  onClick={() => handleDeleteDoc(doc.id, true)}
                                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-amber-50 hover:text-amber-700"
                                >
                                  <HardDrive className="h-3.5 w-3.5" strokeWidth={1.6} />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Delete document row"
                                onClick={() => handleDeleteDoc(doc.id, false)}
                                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                              </button>
                            </div>
                          </div>

                          {/* Bottom bar: Upload/Replace file + Editable Expiry */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)]/70 pt-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--brand-blue)] hover:bg-blue-50/50 hover:text-[var(--brand-blue)]">
                              <Upload className="h-3 w-3" strokeWidth={1.7} />
                              <span>
                                {isReplacing
                                  ? "Uploading..."
                                  : doc.filePath
                                  ? "Replace file"
                                  : "Upload file"}
                              </span>
                              <input
                                type="file"
                                disabled={isReplacing}
                                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleReplaceDocFile(doc.id, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>

                            <div className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                              <span>Expiry</span>
                              <DateTimePicker
                                mode="date"
                                size="sm"
                                value={doc.expiryDate || null}
                                ariaLabel={`Expiry date for ${doc.label}`}
                                placeholder="Set date"
                                onChange={(val) =>
                                  handleUpdateDoc(
                                    doc.id,
                                    { expiryDate: val || null },
                                    "Expiry date saved"
                                  )
                                }
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "tasks" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateTask}
                  className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4"
                >
                  <div className="text-[13.5px] font-semibold">
                    Create task with email deadline alert
                  </div>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={`e.g. Contact ${contact.fullName} for passport copy`}
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                  />
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11.5px] text-[var(--text-muted)]">
                        Deadline date & time
                      </label>
                      <DateTimePicker
                        mode="datetime"
                        size="sm"
                        value={taskDeadline}
                        placeholder="Pick deadline..."
                        onChange={setTaskDeadline}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] text-[var(--text-muted)]">
                        Assign & notify
                      </label>
                      <SelectDropdown
                        value={taskAssigneeId}
                        onChange={setTaskAssigneeId}
                        ariaLabel="Task assignee"
                        size="sm"
                        fullWidth
                        options={[
                          { value: "", label: "Both Processing Team" },
                          ...teamMembers.map((m) => ({
                            value: String(m.id),
                            label: m.name,
                            dotColor: m.avatarColor,
                          })),
                        ]}
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    placeholder="Optional notes included in the reminder email..."
                    className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12.5px] outline-none focus:border-[var(--brand-blue)]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingTask || !taskTitle.trim() || !taskDeadline}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90 disabled:opacity-40"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      {savingTask ? "Saving..." : "Schedule task"}
                    </button>
                  </div>
                </form>

                {tasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] py-8 text-center text-[13px] text-[var(--text-muted)]">
                    No tasks for this contact yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((task) => {
                      const done = task.status === "COMPLETED";
                      return (
                        <div
                          key={task.id}
                          className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                            done
                              ? "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 opacity-75"
                              : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div
                              className={`text-[13.5px] font-medium ${
                                done ? "line-through text-[var(--text-muted)]" : ""
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock className="h-3 w-3" />
                                {formatDubaiShort(task.deadlineAt)}
                              </span>
                              <span>· {task.assignedToName || "Processing Team"}</span>
                              {task.reminderSentAt && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700">
                                  Email sent ✓
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium ${
                              done
                                ? "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {done ? "Reopen" : "Done"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
