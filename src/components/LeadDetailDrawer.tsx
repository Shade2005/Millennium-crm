"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X,
  ExternalLink,
  Phone,
  Clock,
  CheckCircle2,
  FileText,
  Send,
  Calendar,
} from "lucide-react";
import {
  buildWhatsAppUrl,
  fillTemplate,
  formatAed,
  QUICK_REPLY_TEMPLATES,
  SERVICES,
  SOURCE_LABELS,
  type DocumentStatus,
} from "@/lib/domain";
import { useDialogLightDismiss } from "@/lib/validation";
import type {
  ActivityDTO,
  AdvisorDTO,
  LeadDocumentDTO,
  LeadSummaryDTO,
} from "@/types/crm";

interface LeadDetailDrawerProps {
  leadId: number | null;
  advisors: AdvisorDTO[];
  isAdmin?: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export function LeadDetailDrawer({
  leadId,
  advisors,
  isAdmin = false,
  onClose,
  onUpdated,
}: LeadDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = leadId !== null;
  useDialogLightDismiss(dialogRef, open, onClose);

  const [lead, setLead] = useState<LeadSummaryDTO | null>(null);
  const [documents, setDocuments] = useState<LeadDocumentDTO[]>([]);
  const [activities, setActivities] = useState<ActivityDTO[]>([]);
  const [tab, setTab] = useState<"overview" | "documents" | "whatsapp">("overview");
  const [loading, setLoading] = useState(false);

  const [noteBody, setNoteBody] = useState("");
  const [whatsappDraft, setWhatsappDraft] = useState("");
  const [newDocLabel, setNewDocLabel] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadDetail(id: number) {
    setLoading(true);
    try {
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setLead(data.lead);
      setDocuments(data.documents || []);
      setActivities(data.activities || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (leadId !== null) {
      loadDetail(leadId);
      setTab("overview");
    }
  }, [leadId]);

  async function patchLead(updates: Record<string, unknown>) {
    if (!lead) return;
    setSaving(true);
    try {
      await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      await loadDetail(lead.id);
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function logActivity(
    type: "NOTE" | "CALL" | "WHATSAPP" | "FOLLOWUP",
    body: string,
    nextFollowupAt?: string | null
  ) {
    if (!lead || !body.trim()) return;
    setSaving(true);
    try {
      await fetch(`/api/leads/${lead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          direction: type === "NOTE" ? "INTERNAL" : "OUTBOUND",
          body,
          nextFollowupAt,
        }),
      });
      setNoteBody("");
      setWhatsappDraft("");
      await loadDetail(lead.id);
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function updateDocumentStatus(docId: number, status: DocumentStatus) {
    if (!lead) return;
    await fetch(`/api/leads/${lead.id}/documents`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: docId, status }),
    });
    await loadDetail(lead.id);
    onUpdated();
  }

  async function updateDocumentExpiry(docId: number, expiryDate: string) {
    if (!lead) return;
    await fetch(`/api/leads/${lead.id}/documents`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: docId, expiryDate }),
    });
    await loadDetail(lead.id);
  }

  async function handleAddCustomDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!lead || !newDocLabel.trim()) return;
    await fetch(`/api/leads/${lead.id}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newDocLabel.trim(), required: true }),
    });
    setNewDocLabel("");
    await loadDetail(lead.id);
    onUpdated();
  }

  const serviceDef = lead ? SERVICES[lead.service] : null;
  const verifiedCount = documents.filter((d) => d.status === "VERIFIED").length;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="drawer-lead-name"
      className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(540px,100vw)] border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      {!lead || loading ? (
        <div className="flex h-full items-center justify-center p-8 text-[14px] text-[var(--text-muted)]">
          Loading case details...
        </div>
      ) : (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="border-b border-[var(--border-hairline)] px-6 py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="drawer-lead-name"
                  className="text-[18px] font-semibold tracking-[-0.01em]"
                >
                  {lead.fullName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                  <span>{serviceDef?.label}</span>
                  <span>·</span>
                  <span>{lead.corridor}</span>
                  <span>·</span>
                  <span>{lead.language}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close case drawer"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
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
                    patchLead({ markContacted: true });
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
                  onClick={() => patchLead({ markContacted: true })}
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
                  { id: "overview", label: "Overview & activity" },
                  {
                    id: "documents",
                    label: `Documents (${verifiedCount}/${documents.length})`,
                  },
                  { id: "whatsapp", label: "WhatsApp templates" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium transition-[background-color,color] duration-150 ${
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
              <div className="space-y-6">
                {/* Editable controls */}
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-band)] p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Pipeline stage
                    </label>
                    <select
                      value={lead.stage}
                      onChange={(e) => patchLead({ stage: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] font-medium"
                    >
                      {serviceDef?.stages.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Assigned advisor
                    </label>
                    {isAdmin ? (
                      <select
                        value={lead.assignedAdvisorId ?? ""}
                        onChange={(e) =>
                          patchLead({
                            assignedAdvisorId: e.target.value
                              ? Number(e.target.value)
                              : null,
                          })
                        }
                        className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] font-medium"
                      >
                        <option value="">Unassigned</option>
                        {advisors.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
                        {lead.advisor?.name || "Assigned to you"}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Deal value (AED)
                    </label>
                    <input
                      type="number"
                      defaultValue={lead.dealValueAed}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val) && val !== lead.dealValueAed) {
                          patchLead({ dealValueAed: val });
                        }
                      }}
                      className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Retainer collected (AED)
                    </label>
                    <input
                      type="number"
                      defaultValue={lead.retainerPaidAed}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val) && val !== lead.retainerPaidAed) {
                          patchLead({ retainerPaidAed: val });
                        }
                      }}
                      className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Next follow-up
                    </label>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.5} />
                      <input
                        type="datetime-local"
                        defaultValue={
                          lead.nextFollowupAt
                            ? new Date(lead.nextFollowupAt).toISOString().slice(0, 16)
                            : ""
                        }
                        onBlur={(e) => {
                          if (e.target.value) {
                            patchLead({
                              nextFollowupAt: new Date(e.target.value).toISOString(),
                            });
                          }
                        }}
                        className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px]"
                      />
                    </div>
                  </div>
                </div>

                {/* Attribution metadata */}
                <div className="space-y-1.5 text-[13px]">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Source</span>
                    <span className="font-medium">{SOURCE_LABELS[lead.source]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Campaign</span>
                    <span className="font-medium">{lead.campaignName}</span>
                  </div>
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

                {/* Add note / call log */}
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                  <label htmlFor="case-note-input" className="block text-[13px] font-medium">
                    Log call or internal note
                  </label>
                  <textarea
                    id="case-note-input"
                    rows={2}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Summarize call outcome or next step"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving || !noteBody.trim()}
                      onClick={() => logActivity("NOTE", noteBody)}
                      className="rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-40"
                    >
                      Save note
                    </button>
                    <button
                      type="button"
                      disabled={saving || !noteBody.trim()}
                      onClick={() => logActivity("CALL", noteBody)}
                      className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                    >
                      Log as call
                    </button>
                  </div>
                </div>

                {/* Timeline */}
                <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <div className="text-[13px] font-medium text-[var(--text-muted)]">
                    Activity timeline
                  </div>
                  <div className="space-y-3">
                    {activities.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-xl border border-[var(--border-hairline)] p-3 text-[13px]"
                      >
                        <div className="mb-1 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span className="font-medium text-[var(--text-secondary)]">
                            {act.type.replace("_", " ")} · {act.advisorName || "Client"}
                          </span>
                          <span className="tabular-nums flex items-center gap-1">
                            <Clock className="h-3 w-3" strokeWidth={1.5} />
                            {new Date(act.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-[var(--text-primary)]">{act.body}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === "documents" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
                  <span>Service checklist for {serviceDef?.label}</span>
                  <span className="tabular-nums font-medium text-[var(--text-primary)]">
                    {verifiedCount} of {documents.length} verified
                  </span>
                </div>

                <div className="space-y-2.5">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-[var(--border-hairline)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <FileText
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                            strokeWidth={1.5}
                          />
                          <div>
                            <div className="text-[14px] font-medium text-[var(--text-primary)]">
                              {doc.label}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
                              <span>{doc.required ? "Required" : "Optional"}</span>
                              <span>·</span>
                              <label className="inline-flex items-center gap-1">
                                <span>Expiry</span>
                                <input
                                  type="date"
                                  defaultValue={doc.expiryDate || ""}
                                  onBlur={(e) =>
                                    updateDocumentExpiry(doc.id, e.target.value)
                                  }
                                  className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[12px] text-[var(--text-primary)]"
                                />
                              </label>
                            </div>
                          </div>
                        </div>

                        <select
                          value={doc.status}
                          onChange={(e) =>
                            updateDocumentStatus(
                              doc.id,
                              e.target.value as DocumentStatus
                            )
                          }
                          aria-label={`Status for ${doc.label}`}
                          className={`rounded-lg border px-2.5 py-1 text-[12px] font-medium ${
                            doc.status === "VERIFIED"
                              ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                              : doc.status === "SUBMITTED"
                              ? "border-transparent bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                              : "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <option value="MISSING">Missing</option>
                          <option value="SUBMITTED">Submitted</option>
                          <option value="VERIFIED">Verified</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddCustomDoc} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={newDocLabel}
                    onChange={(e) => setNewDocLabel(e.target.value)}
                    placeholder="Add extra document requirement"
                    className="flex-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[13px] font-medium text-white"
                  >
                    Add item
                  </button>
                </form>
              </div>
            )}

            {tab === "whatsapp" && (
              <div className="space-y-4">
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
              Case #{lead.id} · Value {formatAed(lead.dealValueAed)} · Collected{" "}
              {formatAed(lead.retainerPaidAed)}
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Delete case #${lead.id} (${lead.fullName})?`)) {
                    return;
                  }
                  await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
                  onUpdated();
                  onClose();
                }}
                className="font-medium text-[var(--status-danger)] hover:underline"
              >
                Delete case
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
