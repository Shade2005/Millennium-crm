"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  ExternalLink,
  Phone,
  Clock,
  CheckCircle2,
  FileText,
  Send,
  ChevronLeft,
  ChevronRight,
  Link2,
  Pencil,
  Check,
  MessageSquare,
  StickyNote,
  GitCommitHorizontal,
  Plus,
  Trash2,
  Mail,
  Users,
  CalendarClock,
  AlertTriangle,
} from "lucide-react";
import {
  buildWhatsAppUrl,
  DOCUMENT_STATUS_OPTIONS,
  fillTemplate,
  formatAed,
  isClosedStage,
  isRetainerOrLater,
  LANGUAGES,
  normalizeDocumentStatus,
  QUICK_REPLY_TEMPLATES,
  sanitizeNotesForAdvisor,
  SERVICES,
  SOURCE_LABELS,
  type ActivityType,
  type CanonicalDocumentStatus,
  type DocumentStatus,
} from "@/lib/domain";
import { useDialogLightDismiss } from "@/lib/validation";
import { useToast } from "@/components/ToastProvider";
import { DrawerSkeleton } from "@/components/Skeletons";
import { SelectDropdown } from "@/components/SelectDropdown";
import { DateTimePicker } from "@/components/DateTimePicker";
import { PaymentPlanPanel } from "@/components/PaymentPlanPanel";
import { getLiveSlaState, useLiveClock } from "@/lib/useLiveSla";
import type {
  ActivityDTO,
  AdvisorDTO,
  LeadDocumentDTO,
  LeadSummaryDTO,
  PaymentInstallmentDTO,
} from "@/types/crm";

type TimelineFilter =
  | "ALL"
  | "WHATSAPP"
  | "CALL"
  | "MEETING"
  | "EMAIL"
  | "NOTE"
  | "SYSTEM";

type LoggableActivityType =
  | "NOTE"
  | "CALL"
  | "WHATSAPP"
  | "MEETING"
  | "EMAIL"
  | "IG_DM";

const LOG_ACTIVITY_OPTIONS: { value: LoggableActivityType; label: string }[] = [
  { value: "NOTE", label: "Internal note" },
  { value: "CALL", label: "Phone call" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "MEETING", label: "Office visit / Meeting" },
  { value: "EMAIL", label: "Email" },
  { value: "IG_DM", label: "Instagram DM" },
];

interface LeadDetailDrawerProps {
  leadId: number | null;
  advisors: AdvisorDTO[];
  isAdmin?: boolean;
  leadIds?: number[];
  onNavigateLead?: (id: number) => void;
  onOptimisticDelete?: (id: number) => void;
  onCancelDelete?: (id: number) => void;
  onClose: () => void;
  onUpdated: () => void;
}

function formatDayBucket(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

function getActivityMeta(type: ActivityType) {
  switch (type) {
    case "WHATSAPP":
    case "IG_DM":
      return {
        label: type === "IG_DM" ? "Instagram DM" : "WhatsApp",
        icon: MessageSquare,
        isSystem: false,
      };
    case "CALL":
      return { label: "Phone call", icon: Phone, isSystem: false };
    case "MEETING":
      return { label: "Office visit / Meeting", icon: Users, isSystem: false };
    case "EMAIL":
      return { label: "Email", icon: Mail, isSystem: false };
    case "FOLLOWUP":
      return { label: "Follow-up", icon: CalendarClock, isSystem: false };
    case "NOTE":
      return { label: "Internal note", icon: StickyNote, isSystem: false };
    default:
      return {
        label: type.replace("_", " "),
        icon: GitCommitHorizontal,
        isSystem: true,
      };
  }
}

export function LeadDetailDrawer({
  leadId,
  advisors,
  isAdmin = false,
  leadIds = [],
  onNavigateLead,
  onOptimisticDelete,
  onCancelDelete,
  onClose,
  onUpdated,
}: LeadDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = leadId !== null;
  useDialogLightDismiss(dialogRef, open, onClose);
  const { toast } = useToast();
  const nowMs = useLiveClock(15_000);

  const [lead, setLead] = useState<LeadSummaryDTO | null>(null);
  const [documents, setDocuments] = useState<LeadDocumentDTO[]>([]);
  const [activities, setActivities] = useState<ActivityDTO[]>([]);
  const [paymentInstallments, setPaymentInstallments] = useState<PaymentInstallmentDTO[]>([]);
  const [tab, setTab] = useState<"overview" | "payments" | "documents" | "whatsapp">("overview");
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>("ALL");
  const [loading, setLoading] = useState(false);

  const [noteBody, setNoteBody] = useState("");
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [logType, setLogType] = useState<LoggableActivityType>("NOTE");
  const [followupDraftIso, setFollowupDraftIso] = useState<string | null>(null);
  const [whatsappDraft, setWhatsappDraft] = useState("");
  const [showAddDocForm, setShowAddDocForm] = useState(false);
  const [newDocLabel, setNewDocLabel] = useState("");
  const [newDocStatus, setNewDocStatus] = useState<CanonicalDocumentStatus>("PENDING");
  const [newDocExpiry, setNewDocExpiry] = useState("");
  const [addingDoc, setAddingDoc] = useState(false);
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [editingDocLabel, setEditingDocLabel] = useState("");
  const [showPaymentFields, setShowPaymentFields] = useState(false);
  const [stageGate, setStageGate] = useState<{
    targetStage: string;
    retainerInput: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline contact editor state
  const [editingContact, setEditingContact] = useState(false);
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editCorridor, setEditCorridor] = useState("");
  const [editLanguage, setEditLanguage] = useState("English");

  const currentIdx = leadId !== null ? leadIds.indexOf(leadId) : -1;
  const prevLeadId = currentIdx > 0 ? leadIds[currentIdx - 1] : null;
  const nextLeadId =
    currentIdx >= 0 && currentIdx < leadIds.length - 1 ? leadIds[currentIdx + 1] : null;

  async function loadDetail(id: number, silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setLead(data.lead);
      setFollowupDraftIso(data.lead?.nextFollowupAt ?? null);
      setDocuments(data.documents || []);
      setActivities(data.activities || []);
      setPaymentInstallments(data.paymentInstallments || []);
      if (
        data.lead &&
        (data.lead.retainerPaidAed > 0 ||
          data.lead.dealValueAed > 0 ||
          isRetainerOrLater(data.lead.service, data.lead.stage))
      ) {
        setShowPaymentFields(true);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    if (leadId !== null) {
      setEditingContact(false);
      setShowAddDocForm(false);
      setEditingDocId(null);
      setShowPaymentFields(false);
      setStageGate(null);
      setNewDocLabel("");
      setNewDocStatus("PENDING");
      setNewDocExpiry("");
      setFollowupDraftIso(null);
      setTimelineFilter("ALL");
      setTab("overview");
      loadDetail(leadId);
    } else {
      setLead(null);
    }
  }, [leadId]);

  // Keyboard Alt+Left / Alt+Right stepping when drawer is open
  useEffect(() => {
    if (!open || !onNavigateLead) return;
    function handleKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "[" && prevLeadId !== null) {
        e.preventDefault();
        onNavigateLead?.(prevLeadId);
      } else if (e.key === "]" && nextLeadId !== null) {
        e.preventDefault();
        onNavigateLead?.(nextLeadId);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, prevLeadId, nextLeadId, onNavigateLead]);

  function startContactEdit() {
    if (!lead || !isAdmin) return;
    setEditPhone(lead.phone);
    setEditEmail(lead.email || "");
    setEditCorridor(lead.corridor);
    setEditLanguage(lead.language);
    setEditingContact(true);
  }

  async function saveContactEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!lead || !isAdmin) return;
    setEditingContact(false);
    await patchLead(
      {
        phone: editPhone.trim(),
        email: editEmail.trim(),
        corridor: editCorridor.trim(),
        language: editLanguage,
      },
      { toastMessage: "Client details updated" }
    );
  }

  async function patchLead(
    updates: Record<string, unknown>,
    options?: {
      toastMessage?: string;
      undoPayload?: Record<string, unknown>;
    }
  ) {
    if (!lead) return;
    const prevLead = lead;

    // Optimistic local state update
    const nextLead: LeadSummaryDTO = { ...lead };
    if (typeof updates.stage === "string") {
      nextLead.stage = updates.stage;
      if (isClosedStage(updates.stage)) {
        nextLead.nextFollowupAt = null;
      }
    }
    if (typeof updates.phone === "string") {
      nextLead.phone = updates.phone;
      nextLead.whatsapp = updates.phone;
    }
    if (typeof updates.email === "string") nextLead.email = updates.email;
    if (typeof updates.corridor === "string") nextLead.corridor = updates.corridor;
    if (typeof updates.language === "string") nextLead.language = updates.language;
    if (typeof updates.dealValueAed === "number") nextLead.dealValueAed = updates.dealValueAed;
    if (typeof updates.retainerPaidAed === "number") {
      nextLead.retainerPaidAed = updates.retainerPaidAed;
    }
    if (updates.nextFollowupAt !== undefined) {
      nextLead.nextFollowupAt = updates.nextFollowupAt as string | null;
    }
    if (updates.assignedAdvisorId !== undefined) {
      const advId = updates.assignedAdvisorId as number | null;
      nextLead.assignedAdvisorId = advId;
      const found = advisors.find((a) => a.id === advId) ?? null;
      nextLead.advisor = found
        ? {
            id: found.id,
            name: found.name,
            title: found.title,
            avatarColor: found.avatarColor,
          }
        : null;
    }
    if (updates.markContacted && !nextLead.firstContactedAt) {
      nextLead.firstContactedAt = new Date().toISOString();
      if (nextLead.stage === "New Lead" && updates.stage === undefined) {
        nextLead.stage = "Contacted";
      }
    }
    if (updates.firstContactedAt !== undefined) {
      nextLead.firstContactedAt = updates.firstContactedAt as string | null;
    }

    setLead(nextLead);
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${prevLead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        setLead(prevLead);
        toast({ message: "Could not save change — reverted", tone: "danger" });
        return;
      }

      if (options?.toastMessage) {
        toast({
          message: options.toastMessage,
          tone: "success",
          onUndo: options.undoPayload
            ? async () => {
                await fetch(`/api/leads/${prevLead.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(options.undoPayload),
                });
                await loadDetail(prevLead.id, true);
                onUpdated();
              }
            : undefined,
        });
      }

      await loadDetail(prevLead.id, true);
      onUpdated();
    } catch {
      setLead(prevLead);
      toast({ message: "Network error — change reverted", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  async function logActivity(
    type: LoggableActivityType,
    body: string,
    nextFollowupAt?: string | null
  ) {
    if (!lead || !body.trim()) return;
    const trimmed = body.trim();
    const tempId = -Date.now();
    const direction = type === "NOTE" ? "INTERNAL" : "OUTBOUND";
    const optimisticAct: ActivityDTO = {
      id: tempId,
      leadId: lead.id,
      advisorId: null,
      advisorName: "You",
      type,
      direction,
      body: trimmed,
      createdAt: new Date().toISOString(),
    };

    const prevActs = activities;
    setActivities((cur) => [optimisticAct, ...cur]);
    setNoteBody("");
    if (noteTextareaRef.current) {
      noteTextareaRef.current.style.height = "auto";
    }
    setWhatsappDraft("");
    setSaving(true);

    try {
      const res = await fetch(`/api/leads/${lead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          direction,
          body: trimmed,
          nextFollowupAt,
        }),
      });
      if (!res.ok) {
        setActivities(prevActs);
        toast({ message: "Failed to log activity", tone: "danger" });
        return;
      }
      const label =
        LOG_ACTIVITY_OPTIONS.find((o) => o.value === type)?.label || "Activity";
      toast({
        message: `${label} logged`,
        tone: "success",
      });
      await loadDetail(lead.id, true);
      onUpdated();
    } catch {
      setActivities(prevActs);
      toast({ message: "Network error logging activity", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  async function updateDocumentStatus(docId: number, status: DocumentStatus) {
    if (!lead) return;
    const prevDocs = documents;
    const targetDoc = documents.find((d) => d.id === docId);
    const prevStatus = targetDoc?.status;

    setDocuments((cur) => cur.map((d) => (d.id === docId ? { ...d, status } : d)));

    try {
      const res = await fetch(`/api/leads/${lead.id}/documents`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: docId, status }),
      });
      if (!res.ok) {
        setDocuments(prevDocs);
        toast({ message: "Could not update document status", tone: "danger" });
        return;
      }
      toast({
        message: `${targetDoc?.label || "Document"} marked ${status.toLowerCase()}`,
        tone: "success",
        onUndo: prevStatus
          ? async () => {
              await fetch(`/api/leads/${lead.id}/documents`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ documentId: docId, status: prevStatus }),
              });
              await loadDetail(lead.id, true);
              onUpdated();
            }
          : undefined,
      });
      onUpdated();
    } catch {
      setDocuments(prevDocs);
      toast({ message: "Network error updating document", tone: "danger" });
    }
  }

  async function updateDocumentExpiry(docId: number, expiryDate: string) {
    if (!lead) return;
    setDocuments((cur) => cur.map((d) => (d.id === docId ? { ...d, expiryDate } : d)));
    await fetch(`/api/leads/${lead.id}/documents`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: docId, expiryDate }),
    });
    toast({ message: "Document expiry saved", tone: "success" });
    onUpdated();
  }

  async function handleAddCustomDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!lead || !newDocLabel.trim() || addingDoc) return;
    const label = newDocLabel.trim();
    const status = newDocStatus;
    const expiryDate = newDocExpiry || null;
    setAddingDoc(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, status, expiryDate }),
      });
      if (!res.ok) {
        toast({ message: "Could not add document", tone: "danger" });
        return;
      }
      setNewDocLabel("");
      setNewDocExpiry("");
      setNewDocStatus("PENDING");
      setShowAddDocForm(false);
      toast({ message: `Added "${label}"`, tone: "success" });
      await loadDetail(lead.id, true);
      onUpdated();
    } catch {
      toast({ message: "Network error adding document", tone: "danger" });
    } finally {
      setAddingDoc(false);
    }
  }

  async function saveDocumentRename(docId: number) {
    if (!lead) return;
    const trimmed = editingDocLabel.trim();
    const targetDoc = documents.find((d) => d.id === docId);
    setEditingDocId(null);
    if (!trimmed || !targetDoc || trimmed === targetDoc.label) return;

    const prevDocs = documents;
    setDocuments((cur) =>
      cur.map((d) => (d.id === docId ? { ...d, label: trimmed } : d))
    );
    try {
      const res = await fetch(`/api/leads/${lead.id}/documents`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: docId, label: trimmed }),
      });
      if (!res.ok) {
        setDocuments(prevDocs);
        toast({ message: "Could not rename document", tone: "danger" });
        return;
      }
      toast({ message: `Renamed to "${trimmed}"`, tone: "success" });
      onUpdated();
    } catch {
      setDocuments(prevDocs);
      toast({ message: "Network error renaming document", tone: "danger" });
    }
  }

  async function deleteDocument(docId: number) {
    if (!lead) return;
    const prevDocs = documents;
    const targetDoc = documents.find((d) => d.id === docId);
    setDocuments((cur) => cur.filter((d) => d.id !== docId));
    try {
      const res = await fetch(
        `/api/leads/${lead.id}/documents?documentId=${docId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setDocuments(prevDocs);
        toast({ message: "Could not remove document", tone: "danger" });
        return;
      }
      toast({
        message: `Removed "${targetDoc?.label || "document"}"`,
        tone: "success",
      });
      await loadDetail(lead.id, true);
      onUpdated();
    } catch {
      setDocuments(prevDocs);
      toast({ message: "Network error removing document", tone: "danger" });
    }
  }

  function handleNonBlockingDelete() {
    if (!lead) return;
    const deletedId = lead.id;
    const deletedName = lead.fullName;
    let cancelled = false;

    onOptimisticDelete?.(deletedId);
    onClose();

    const timer = setTimeout(async () => {
      if (cancelled) return;
      await fetch(`/api/leads/${deletedId}`, { method: "DELETE" });
      onUpdated();
    }, 5000);

    toast({
      message: `Deleted case #${deletedId} (${deletedName})`,
      countdownText: (s) =>
        `Will permanently delete in ${s} ${s === 1 ? "second" : "seconds"}.`,
      durationMs: 5000,
      onUndo: () => {
        cancelled = true;
        clearTimeout(timer);
        onCancelDelete?.(deletedId);
        toast({ message: `Restored ${deletedName}`, tone: "success" });
      },
    });
  }

  function handleCopyDeepLink() {
    if (!lead) return;
    const url = new URL(window.location.href);
    url.searchParams.set("lead", String(lead.id));
    navigator.clipboard?.writeText(url.toString());
    toast({ message: `Copied direct link to Case #${lead.id}`, tone: "success" });
  }

  const serviceDef = lead ? SERVICES[lead.service] : null;
  const verifiedCount = documents.filter((d) => d.status === "VERIFIED").length;
  const liveSla = lead
    ? getLiveSlaState(lead.createdAt, lead.firstContactedAt, nowMs, lead.stage)
    : null;

  const handoverInfo = useMemo(() => {
    if (!lead || !lead.assignedAdvisorId || isClosedStage(lead.stage)) {
      return null;
    }
    const transferAct = activities.find((a) =>
      a.body.startsWith("Lead transferred from ")
    );
    if (!transferAct) return null;
    const transferMs = new Date(transferAct.createdAt).getTime();
    const hasNewOwnerFollowup = activities.some((a) => {
      if (new Date(a.createdAt).getTime() <= transferMs) return false;
      if (a.advisorId !== lead.assignedAdvisorId) return false;
      return !a.body.startsWith("Lead transferred from ") && !a.body.startsWith("Lead assigned to ");
    });
    if (hasNewOwnerFollowup) return null;
    const match = transferAct.body.match(/^Lead transferred from (.+?) to /);
    return {
      fromName: match?.[1] || null,
      at: transferAct.createdAt,
    };
  }, [lead, activities]);

  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      if (timelineFilter === "ALL") return true;
      if (timelineFilter === "WHATSAPP") {
        return act.type === "WHATSAPP" || act.type === "IG_DM";
      }
      if (timelineFilter === "CALL") return act.type === "CALL";
      if (timelineFilter === "MEETING") return act.type === "MEETING";
      if (timelineFilter === "EMAIL") return act.type === "EMAIL";
      if (timelineFilter === "NOTE") return act.type === "NOTE";
      return (
        act.type === "STAGE_CHANGE" ||
        act.type === "DOCUMENT" ||
        act.type === "FOLLOWUP"
      );
    });
  }, [activities, timelineFilter]);

  const groupedActivities = useMemo(() => {
    const groups: { day: string; items: ActivityDTO[] }[] = [];
    for (const act of filteredActivities) {
      const day = formatDayBucket(act.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.day === day) {
        last.items.push(act);
      } else {
        groups.push({ day, items: [act] });
      }
    }
    return groups;
  }, [filteredActivities]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="drawer-lead-name"
      className="drawer-dialog ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(560px,100vw)] border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      {!lead || loading ? (
        <DrawerSkeleton />
      ) : (
        <div className="animate-fade-only flex h-full flex-col">
          {/* Header */}
          <div className="border-b border-[var(--border-hairline)] px-6 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="drawer-lead-name"
                    className="text-[18px] font-semibold tracking-[-0.01em]"
                  >
                    {lead.fullName}
                  </h2>
                  {handoverInfo && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-100/80 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      Handover{handoverInfo.fromName ? ` · from ${handoverInfo.fromName}` : ""}
                    </span>
                  )}
                  {liveSla?.active && (
                    <span
                      className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        liveSla.breached
                          ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                          : liveSla.warning
                          ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                          : "bg-[var(--bg-band)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <Clock className="h-3 w-3" strokeWidth={1.75} />
                      {liveSla.label}
                    </span>
                  )}
                </div>

                {!editingContact || !isAdmin ? (
                  <div className="mt-1 space-y-1 text-[13px] text-[var(--text-secondary)]">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{serviceDef?.label}</span>
                      <span>·</span>
                      <span>{lead.corridor.replace(/\s*->\s*/g, " → ")}</span>
                      <span>·</span>
                      <span>{lead.language}</span>
                      {lead.email && (
                        <>
                          <span>·</span>
                          <span className="truncate">{lead.email}</span>
                        </>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={startContactEdit}
                          title="Edit phone, email, corridor, or language inline"
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3 w-3" strokeWidth={1.5} />
                          Edit
                        </button>
                      )}
                    </div>
                    <div
                      title={new Date(lead.createdAt).toLocaleString()}
                      className="tabular-nums text-[12px] text-[var(--text-muted)]"
                    >
                      Added {formatDayBucket(lead.createdAt)},{" "}
                      {new Date(lead.createdAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={saveContactEdit}
                    className="animate-card-in mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-2.5"
                  >
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Phone / WhatsApp"
                      aria-label="Phone"
                      required
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px]"
                    />
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Email"
                      aria-label="Email"
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px]"
                    />
                    <input
                      type="text"
                      value={editCorridor}
                      onChange={(e) => setEditCorridor(e.target.value)}
                      placeholder="Corridor (e.g. UAE -> UK)"
                      aria-label="Corridor"
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px]"
                    />
                    <SelectDropdown
                      value={editLanguage}
                      onChange={setEditLanguage}
                      ariaLabel="Language"
                      size="xs"
                      fullWidth
                      options={LANGUAGES.map((lang) => ({ value: lang, label: lang }))}
                    />
                    <div className="col-span-2 flex justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingContact(false)}
                        className="rounded-md px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-obsidian)] px-2.5 py-1 text-[12px] font-medium text-white"
                      >
                        <Check className="h-3 w-3" strokeWidth={1.75} />
                        Save
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {onNavigateLead && leadIds.length > 1 && (
                  <div className="mr-1 flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5">
                    <button
                      type="button"
                      disabled={prevLeadId === null}
                      onClick={() => prevLeadId !== null && onNavigateLead(prevLeadId)}
                      title="Previous case ([)"
                      aria-label="Previous case"
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] disabled:opacity-35"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    <span className="tabular-nums px-1 text-[11px] text-[var(--text-muted)]">
                      {currentIdx + 1}/{leadIds.length}
                    </span>
                    <button
                      type="button"
                      disabled={nextLeadId === null}
                      onClick={() => nextLeadId !== null && onNavigateLead(nextLeadId)}
                      title="Next case (])"
                      aria-label="Next case"
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] disabled:opacity-35"
                    >
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyDeepLink}
                  title="Copy direct link to this case"
                  aria-label="Copy case link"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <Link2 className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close case drawer"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {/* Quick action bar */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <a
                href={buildWhatsAppUrl(
                  lead.whatsapp || lead.phone,
                  whatsappDraft ||
                    `Hi ${lead.fullName.split(" ")[0]}, following up from Millennium Advisory regarding your ${lead.corridor} inquiry.`
                )}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  if (!lead.firstContactedAt) {
                    patchLead(
                      { markContacted: true },
                      {
                        toastMessage: `${lead.fullName} marked contacted`,
                        undoPayload: {
                          firstContactedAt: null,
                          stage: lead.stage,
                        },
                      }
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                Open WhatsApp
              </a>

              {!lead.firstContactedAt && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchLead(
                      { markContacted: true },
                      {
                        toastMessage: `${lead.fullName} marked contacted`,
                        undoPayload: {
                          firstContactedAt: null,
                          stage: lead.stage,
                        },
                      }
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-ok)]" strokeWidth={1.5} />
                  Mark contacted
                </button>
              )}

              <a
                href={`tel:${lead.phone}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="tabular-nums">{lead.phone}</span>
              </a>
            </div>

            {/* Segmented tabs */}
            <div className="mt-4 flex gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
              {(
                [
                  { id: "overview", label: "Overview" },
                  {
                    id: "payments",
                    label:
                      paymentInstallments.length > 0
                        ? `Payments (${paymentInstallments.filter((p) => p.status === "PAID").length}/${paymentInstallments.length})`
                        : "Payments",
                  },
                  {
                    id: "documents",
                    label:
                      documents.length > 0
                        ? `Docs (${verifiedCount}/${documents.length})`
                        : "Documents",
                  },
                  { id: "whatsapp", label: "WhatsApp" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-[background-color,color] duration-150 ${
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
              <div key="tab-overview" className="animate-fade-in space-y-6">
                {/* Editable controls */}
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-band)] p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Pipeline stage
                    </label>
                    <SelectDropdown
                      value={lead.stage}
                      ariaLabel="Pipeline stage"
                      size="md"
                      fullWidth
                      onChange={(nextStage) => {
                        if (
                          isRetainerOrLater(lead.service, nextStage) &&
                          lead.retainerPaidAed <= 0
                        ) {
                          setStageGate({
                            targetStage: nextStage,
                            retainerInput: "",
                          });
                          return;
                        }
                        const prevStage = lead.stage;
                        patchLead(
                          { stage: nextStage },
                          {
                            toastMessage: `Moved to ${nextStage}`,
                            undoPayload: { stage: prevStage },
                          }
                        );
                      }}
                      options={(serviceDef?.stages ?? []).map((st) => ({
                        value: st,
                        label: st,
                      }))}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Assigned advisor
                    </label>
                    {isAdmin ? (
                      <SelectDropdown
                        value={lead.assignedAdvisorId ? String(lead.assignedAdvisorId) : ""}
                        ariaLabel="Assigned advisor"
                        size="md"
                        fullWidth
                        onChange={(val) => {
                          const prevAdv = lead.assignedAdvisorId;
                          const nextAdv = val ? Number(val) : null;
                          const advName =
                            advisors.find((a) => a.id === nextAdv)?.name || "Unassigned";
                          patchLead(
                            { assignedAdvisorId: nextAdv },
                            {
                              toastMessage: `Assigned to ${advName}`,
                              undoPayload: { assignedAdvisorId: prevAdv },
                            }
                          );
                        }}
                        options={[
                          { value: "", label: "Unassigned" },
                          ...advisors
                            .filter((a) => a.role !== "admin" && a.active !== false)
                            .map((a) => ({
                              value: String(a.id),
                              label: a.name,
                              dotColor: a.avatarColor,
                            })),
                        ]}
                      />
                    ) : (
                      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
                        {lead.advisor?.name || "Assigned to you"}
                      </div>
                    )}
                  </div>

                  {paymentInstallments.length > 0 ? (
                    <div className="sm:col-span-2 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-[12.5px]">
                      <div className="tabular-nums text-[var(--text-secondary)]">
                        Payment plan:{" "}
                        <strong className="font-semibold text-emerald-700">
                          {formatAed(lead.retainerPaidAed)}
                        </strong>{" "}
                        collected · {formatAed(lead.dealValueAed)} pending (
                        {paymentInstallments.filter((p) => p.status === "PAID").length}/
                        {paymentInstallments.length} paid)
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab("payments")}
                        className="shrink-0 font-medium text-[var(--brand-blue)] hover:underline"
                      >
                        Manage plan →
                      </button>
                    </div>
                  ) : showPaymentFields ? (
                    <>
                      <div>
                        <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                          Collected (AED)
                        </label>
                        <input
                          key={`ret-${lead.id}-${lead.retainerPaidAed}`}
                          type="number"
                          min={0}
                          defaultValue={lead.retainerPaidAed}
                          onBlur={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (val !== lead.retainerPaidAed) {
                              patchLead(
                                { retainerPaidAed: val },
                                {
                                  toastMessage: `Collected updated to ${formatAed(val)}`,
                                  undoPayload: { retainerPaidAed: lead.retainerPaidAed },
                                }
                              );
                            }
                          }}
                          className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                          Pending / To be paid later (AED)
                        </label>
                        <input
                          key={`deal-${lead.id}-${lead.dealValueAed}`}
                          type="number"
                          min={0}
                          defaultValue={lead.dealValueAed}
                          onBlur={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (val !== lead.dealValueAed) {
                              patchLead(
                                { dealValueAed: val },
                                {
                                  toastMessage: `Pending balance set to ${formatAed(val)}`,
                                  undoPayload: { dealValueAed: lead.dealValueAed },
                                }
                              );
                            }
                          }}
                          className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px]"
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setTab("payments")}
                          className="text-[12px] font-medium text-[var(--brand-blue)] hover:underline"
                        >
                          Switch to installment payment plan →
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Attribution & Dates metadata */}
                <div className="space-y-1.5 text-[13px]">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Lead received</span>
                    <span className="tabular-nums font-medium">
                      {new Date(lead.createdAt).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  {lead.nextFollowupAt && (
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Next follow-up</span>
                      <span className="tabular-nums font-medium text-[var(--brand-blue)]">
                        {new Date(lead.nextFollowupAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  )}
                  {isAdmin && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Source</span>
                        <span className="font-medium">{SOURCE_LABELS[lead.source]}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted)]">Campaign</span>
                        <span className="font-medium">{lead.campaignName}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">SLA status</span>
                    <span
                      className={`font-medium ${
                        lead.firstContactedAt
                          ? "text-[var(--status-ok)]"
                          : "text-[var(--accent)]"
                      }`}
                    >
                      {lead.firstContactedAt
                        ? `Contacted ${new Date(lead.firstContactedAt).toLocaleString()}`
                        : "Awaiting first contact"}
                    </span>
                  </div>
                </div>

                {(isAdmin ? lead.notes : sanitizeNotesForAdvisor(lead.notes))?.trim() && (
                  <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      {isAdmin ? "Form / Lead details" : "Client inquiry details"}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(isAdmin ? lead.notes : sanitizeNotesForAdvisor(lead.notes))
                        .split(" | ")
                        .map((part) => part.trim())
                        .filter(Boolean)
                        .map((part, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[12px] text-[var(--text-primary)]"
                          >
                            {part}
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                {/* Log activity (unlimited multi-line note) */}
                <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="case-note-input" className="block text-[13px] font-medium">
                      Log activity / remark
                    </label>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      No word limit · Ctrl+Enter to save
                    </span>
                  </div>
                  <textarea
                    ref={noteTextareaRef}
                    id="case-note-input"
                    rows={3}
                    value={noteBody}
                    onChange={(e) => {
                      setNoteBody(e.target.value);
                      const el = e.currentTarget;
                      el.style.height = "auto";
                      el.style.height = `${Math.min(320, Math.max(84, el.scrollHeight))}px`;
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && noteBody.trim() && !saving) {
                        e.preventDefault();
                        const unsavedFollowup =
                          followupDraftIso && followupDraftIso !== lead.nextFollowupAt
                            ? followupDraftIso
                            : undefined;
                        logActivity(logType, noteBody, unsavedFollowup);
                      }
                    }}
                    placeholder="Write detailed call summary, WhatsApp notes, eligibility details, or follow-up plan..."
                    className="min-h-[84px] max-h-[320px] w-full resize-y rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] leading-relaxed outline-none focus:border-[var(--bg-obsidian)]"
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <label
                      htmlFor="log-activity-type"
                      className="text-[12px] text-[var(--text-muted)]"
                    >
                      Log as
                    </label>
                    <SelectDropdown
                      id="log-activity-type"
                      value={logType}
                      onChange={(val) => setLogType(val as LoggableActivityType)}
                      ariaLabel="Log activity type"
                      size="sm"
                      options={LOG_ACTIVITY_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                      }))}
                    />
                    <button
                      type="button"
                      disabled={saving || !noteBody.trim()}
                      onClick={() => {
                        const unsavedFollowup =
                          followupDraftIso && followupDraftIso !== lead.nextFollowupAt
                            ? followupDraftIso
                            : undefined;
                        logActivity(logType, noteBody, unsavedFollowup);
                      }}
                      className="rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40"
                    >
                      Save entry
                    </button>
                  </div>
                </div>

                {/* Schedule Follow-up (standalone custom date & time + quick presets + Log follow-up button) */}
                <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                      <CalendarClock className="h-4 w-4 text-[var(--brand-blue)]" strokeWidth={1.7} />
                      <span>Schedule follow-up</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { days: 1, label: "Tomorrow" },
                          { days: 2, label: "In 2 days" },
                          { days: 7, label: "Next week" },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() => {
                            const d = new Date(Date.now() + preset.days * 86_400_000);
                            const fmt = new Intl.DateTimeFormat("en-CA", {
                              timeZone: "Asia/Dubai",
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                            });
                            const [y, m, day] = fmt.format(d).split("-").map(Number);
                            setFollowupDraftIso(
                              new Date(Date.UTC(y, m - 1, day, 7, 0, 0, 0)).toISOString()
                            );
                          }}
                          className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[210px] flex-1">
                      <DateTimePicker
                        mode="datetime"
                        size="sm"
                        value={followupDraftIso}
                        ariaLabel="Follow-up date and time"
                        placeholder="Pick date & time..."
                        onChange={(val) => setFollowupDraftIso(val)}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={saving || !followupDraftIso}
                      onClick={() => {
                        if (!followupDraftIso) return;
                        const label = new Date(followupDraftIso).toLocaleString([], {
                          day: "2-digit",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        });
                        patchLead(
                          { nextFollowupAt: followupDraftIso },
                          {
                            toastMessage: `Follow-up logged for ${label}`,
                            undoPayload: { nextFollowupAt: lead.nextFollowupAt },
                          }
                        );
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand-blue)] px-3 text-[12.5px] font-medium text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-40"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      Log follow-up
                    </button>
                    {lead.nextFollowupAt && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setFollowupDraftIso(null);
                          patchLead(
                            { nextFollowupAt: null },
                            {
                              toastMessage: "Follow-up cleared",
                              undoPayload: { nextFollowupAt: lead.nextFollowupAt },
                            }
                          );
                        }}
                        className="h-8 shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Clear Activity Timeline with visual filters & day grouping */}
                <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      Activity timeline
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: "ALL", label: "All" },
                          { id: "CALL", label: "Calls" },
                          { id: "WHATSAPP", label: "WhatsApp" },
                          { id: "MEETING", label: "Meetings" },
                          { id: "EMAIL", label: "Email" },
                          { id: "NOTE", label: "Notes" },
                          { id: "SYSTEM", label: "System" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTimelineFilter(f.id)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            timelineFilter === f.id
                              ? "bg-[var(--bg-obsidian)] text-white"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {groupedActivities.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-subtle)] px-4 py-4 text-center text-[13px] text-[var(--text-muted)]">
                      No matching activity entries yet.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {groupedActivities.map((grp) => (
                        <div key={grp.day} className="space-y-2">
                          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                            {grp.day}
                          </div>
                          <div className="space-y-2">
                            {grp.items.map((act) => {
                              const meta = getActivityMeta(act.type);
                              const Icon = meta.icon;
                              return (
                                <div
                                  key={act.id}
                                  className={`animate-card-in rounded-xl border p-3 text-[13px] transition-colors duration-200 ease-out ${
                                    meta.isSystem
                                      ? "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70"
                                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                                  }`}
                                >
                                  <div className="mb-1 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                                      <span>{meta.label}</span>
                                      <span>·</span>
                                      <span>{act.advisorName || "Client"}</span>
                                    </span>
                                    <span className="tabular-nums flex items-center gap-1">
                                      <Clock className="h-3 w-3" strokeWidth={1.5} />
                                      {new Date(act.createdAt).toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  </div>
                                  <p
                                    className={`whitespace-pre-wrap break-words leading-relaxed ${
                                      meta.isSystem
                                        ? "text-[var(--text-secondary)]"
                                        : "text-[var(--text-primary)]"
                                    }`}
                                  >
                                    {act.body}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "payments" && (
              <div key="tab-payments">
                <PaymentPlanPanel
                  leadId={lead.id}
                  installments={paymentInstallments}
                  fallbackTotalAed={lead.retainerPaidAed + lead.dealValueAed}
                  onChanged={(nextInsts, totals) => {
                    setPaymentInstallments(nextInsts);
                    if (totals) {
                      setLead((cur) =>
                        cur
                          ? {
                              ...cur,
                              retainerPaidAed: totals.retainerPaidAed,
                              dealValueAed: totals.dealValueAed,
                            }
                          : cur
                      );
                    }
                    loadDetail(lead.id, true);
                    onUpdated();
                  }}
                />
              </div>
            )}

            {tab === "documents" && (
              <div key="tab-documents" className="animate-fade-in space-y-4">
                {documents.length === 0 && !showAddDocForm ? (
                  <div className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-6 py-10 text-center">
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-band)] text-[var(--text-primary)]">
                      <FileText className="h-5 w-5" strokeWidth={1.5} />
                    </div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      No documents tracked yet
                    </h3>
                    <p className="mt-1 max-w-[300px] text-[13px] text-[var(--text-secondary)]">
                      Add your own document or file names to track status and expiry dates for this case.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddDocForm(true)}
                      className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90"
                    >
                      <Plus className="h-4 w-4" strokeWidth={1.75} />
                      Start tracking documents
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--text-secondary)]">
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">
                          Tracked documents
                        </span>
                        {documents.length > 0 && (
                          <span className="tabular-nums ml-2 text-[12px] text-[var(--text-muted)]">
                            {verifiedCount} of {documents.length} verified
                          </span>
                        )}
                      </div>
                      {!showAddDocForm && (
                        <button
                          type="button"
                          onClick={() => setShowAddDocForm(true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-90"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Add document
                        </button>
                      )}
                    </div>

                    {showAddDocForm && (
                      <form
                        onSubmit={handleAddCustomDoc}
                        className="animate-card-in space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-4"
                      >
                        <div>
                          <label
                            htmlFor="new-doc-name"
                            className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                          >
                            Document or file name
                          </label>
                          <input
                            id="new-doc-name"
                            type="text"
                            autoFocus
                            required
                            value={newDocLabel}
                            onChange={(e) => setNewDocLabel(e.target.value)}
                            placeholder="e.g. Passport copy, IELTS TRF, Bank statement"
                            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--bg-obsidian)]"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="new-doc-status"
                              className="mb-1 block text-[12px] text-[var(--text-muted)]"
                            >
                              Status
                            </label>
                            <SelectDropdown
                              id="new-doc-status"
                              value={newDocStatus}
                              onChange={(val) =>
                                setNewDocStatus(val as CanonicalDocumentStatus)
                              }
                              ariaLabel="Document status"
                              size="md"
                              fullWidth
                              options={DOCUMENT_STATUS_OPTIONS}
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="new-doc-expiry"
                              className="mb-1 block text-[12px] text-[var(--text-muted)]"
                            >
                              Expiry date (optional)
                            </label>
                            <DateTimePicker
                              mode="date"
                              value={newDocExpiry || null}
                              ariaLabel="Document expiry date"
                              placeholder="Optional expiry date"
                              onChange={(val) => setNewDocExpiry(val || "")}
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowAddDocForm(false);
                              setNewDocLabel("");
                              setNewDocExpiry("");
                            }}
                            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-band)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={addingDoc || !newDocLabel.trim()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                            {addingDoc ? "Adding..." : "Add document"}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="space-y-2.5">
                      {documents.map((doc) => {
                        const isEditing = editingDocId === doc.id;
                        return (
                          <div
                            key={doc.id}
                            className="rounded-xl border border-[var(--border-hairline)] p-3.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                <FileText
                                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                                  strokeWidth={1.5}
                                />
                                <div className="min-w-0 flex-1">
                                  {isEditing ? (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        saveDocumentRename(doc.id);
                                      }}
                                      className="flex items-center gap-1.5"
                                    >
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingDocLabel}
                                        onChange={(e) =>
                                          setEditingDocLabel(e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === "Escape") {
                                            setEditingDocId(null);
                                          }
                                        }}
                                        onBlur={() => saveDocumentRename(doc.id)}
                                        aria-label="Rename document"
                                        className="w-full rounded-md border border-[var(--bg-obsidian)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[13px] font-medium text-[var(--text-primary)] outline-none"
                                      />
                                    </form>
                                  ) : (
                                    <div className="group flex items-center gap-1.5">
                                      <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                                        {doc.label}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingDocId(doc.id);
                                          setEditingDocLabel(doc.label);
                                        }}
                                        title="Rename document"
                                        aria-label={`Rename ${doc.label}`}
                                        className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                                      >
                                        <Pencil className="h-3 w-3" strokeWidth={1.5} />
                                      </button>
                                    </div>
                                  )}
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-muted)]">
                                    <div className="inline-flex items-center gap-1.5">
                                      <span>Expiry</span>
                                      <DateTimePicker
                                        mode="date"
                                        size="sm"
                                        value={doc.expiryDate || null}
                                        ariaLabel={`Expiry date for ${doc.label}`}
                                        placeholder="Set date"
                                        onChange={(val) =>
                                          updateDocumentExpiry(doc.id, val || "")
                                        }
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {(() => {
                                  const canonicalStatus = normalizeDocumentStatus(doc.status);
                                  return (
                                    <SelectDropdown
                                      value={canonicalStatus}
                                      onChange={(val) =>
                                        updateDocumentStatus(
                                          doc.id,
                                          val as DocumentStatus
                                        )
                                      }
                                      ariaLabel={`Status for ${doc.label}`}
                                      size="xs"
                                      align="right"
                                      tone={
                                        canonicalStatus === "VERIFIED"
                                          ? "ok"
                                          : canonicalStatus === "RECEIVED" ||
                                            canonicalStatus === "REQUESTED"
                                          ? "warn"
                                          : canonicalStatus === "REJECTED"
                                          ? "danger"
                                          : "default"
                                      }
                                      options={DOCUMENT_STATUS_OPTIONS}
                                    />
                                  );
                                })()}
                                <button
                                  type="button"
                                  onClick={() => deleteDocument(doc.id)}
                                  title="Remove document"
                                  aria-label={`Remove ${doc.label}`}
                                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === "whatsapp" && (
              <div key="tab-whatsapp" className="animate-fade-in space-y-4">
                <div className="text-[13px] text-[var(--text-secondary)]">
                  Select a template to prefill a personalized WhatsApp reply.
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_REPLY_TEMPLATES.map((tpl) => {
                    const text = fillTemplate(tpl.body, {
                      name: lead.fullName,
                      corridor: lead.corridor,
                      advisor: lead.advisor?.name || "Millennium Advisory",
                    });
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setWhatsappDraft(text)}
                        className="rounded-xl border border-[var(--border-hairline)] p-3 text-left transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                      >
                        <div className="text-[13px] font-medium text-[var(--text-primary)]">
                          {tpl.title}
                        </div>
                        <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                          {tpl.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-2">
                  <label htmlFor="wa-composer" className="block text-[13px] font-medium">
                    Message draft
                  </label>
                  <textarea
                    id="wa-composer"
                    rows={4}
                    value={whatsappDraft}
                    onChange={(e) => setWhatsappDraft(e.target.value)}
                    placeholder="Write or pick a template above"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!whatsappDraft.trim() || saving}
                      onClick={() => {
                        const url = buildWhatsAppUrl(
                          lead.whatsapp || lead.phone,
                          whatsappDraft
                        );
                        window.open(url, "_blank", "noopener,noreferrer");
                        logActivity("WHATSAPP", whatsappDraft);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Log & open WhatsApp
                    </button>
                    <button
                      type="button"
                      disabled={!whatsappDraft.trim() || saving}
                      onClick={() => logActivity("WHATSAPP", whatsappDraft)}
                      className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[13px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                    >
                      Log only
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-6 py-3 text-[12px] text-[var(--text-muted)] tabular-nums">
            <span>
              Case #{lead.id} · Collected {formatAed(lead.retainerPaidAed)} · Pending{" "}
              {formatAed(lead.dealValueAed)}
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={handleNonBlockingDelete}
                className="font-medium text-[var(--status-danger)] hover:underline"
              >
                Delete case
              </button>
            )}
          </div>

          {stageGate && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Retainer required"
              className="animate-fade-only fixed inset-0 z-[220] flex items-center justify-center bg-black/40 px-4 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setStageGate(null);
              }}
            >
              <div className="animate-modal-in w-full max-w-[400px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-5 shadow-2xl">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]"
                    strokeWidth={1.75}
                  />
                  <div>
                    <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                      Record collected amount for {lead.fullName}
                    </h3>
                    <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                      You must enter an amount in <strong>Collected (AED)</strong> before moving to &ldquo;{stageGate.targetStage}&rdquo;.
                    </p>
                  </div>
                </div>

                <div className="mt-4">
                  <label
                    htmlFor="drawer-stage-gate-retainer"
                    className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    Collected (AED)
                  </label>
                  <input
                    id="drawer-stage-gate-retainer"
                    type="number"
                    min={1}
                    autoFocus
                    placeholder="Enter amount collected in AED"
                    value={stageGate.retainerInput}
                    onChange={(e) =>
                      setStageGate((prev) =>
                        prev ? { ...prev, retainerInput: e.target.value } : null
                      )
                    }
                    className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
                  />
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStageGate(null)}
                    className="rounded-lg border border-[var(--border-strong)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!(Number(stageGate.retainerInput) > 0)}
                    onClick={() => {
                      const amount = Number(stageGate.retainerInput) || 0;
                      if (amount <= 0) return;
                      const targetStage = stageGate.targetStage;
                      const prevStage = lead.stage;
                      const prevRetainer = lead.retainerPaidAed;
                      setStageGate(null);
                      patchLead(
                        { stage: targetStage, retainerPaidAed: amount },
                        {
                          toastMessage: `Moved to ${targetStage} (${formatAed(amount)})`,
                          undoPayload: {
                            stage: prevStage,
                            retainerPaidAed: prevRetainer,
                          },
                        }
                      );
                    }}
                    className="rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Save & move
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
