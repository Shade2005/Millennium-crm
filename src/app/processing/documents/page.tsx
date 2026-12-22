"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  FileText,
  HardDrive,
  Paperclip,
  Search,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import {
  formatBytes,
  ProcessingContactDrawer,
  type ProcessingContactRow,
  type ProcessingDocRow,
  type ProcessingTeamMember,
} from "@/components/ProcessingContactDrawer";
import {
  DOCUMENT_STATUS_OPTIONS,
  normalizeDocumentStatus,
} from "@/lib/domain";

interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
  usedPct: number;
  fileCount: number;
}

function getStatusBadgeClass(status: string): string {
  switch (normalizeDocumentStatus(status)) {
    case "VERIFIED":
      return "bg-emerald-50 text-emerald-700";
    case "RECEIVED":
      return "bg-amber-50 text-amber-800";
    case "REQUESTED":
      return "bg-blue-50 text-blue-700";
    case "REJECTED":
      return "bg-rose-50 text-rose-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function getStatusLabel(status: string): string {
  const canonical = normalizeDocumentStatus(status);
  return (
    DOCUMENT_STATUS_OPTIONS.find((o) => o.value === canonical)?.label || "Pending"
  );
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function ProcessingDocumentsPage() {
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<ProcessingContactRow[]>([]);
  const [documents, setDocuments] = useState<ProcessingDocRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<ProcessingTeamMember[]>([]);
  const [storage, setStorage] = useState<StorageUsage>({
    usedBytes: 0,
    limitBytes: 1024 * 1024 * 1024,
    usedPct: 0,
    fileCount: 0,
  });

  const [search, setSearch] = useState("");
  const [docStatusFilter, setDocStatusFilter] = useState("ALL");
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [cRes, dRes] = await Promise.all([
        fetch("/api/processing/contacts"),
        fetch("/api/processing/documents"),
      ]);
      if (cRes.ok) {
        const cJson = await cRes.json();
        setContacts(cJson.contacts ?? []);
        setTeamMembers(cJson.processingTeam ?? []);
        if (cJson.storage) setStorage(cJson.storage);
      }
      if (dRes.ok) {
        const dJson = await dRes.json();
        setDocuments(dJson.documents ?? []);
        if (dJson.storage) setStorage(dJson.storage);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Group documents by contactId
  const docsByContact = useMemo(() => {
    const map = new Map<number, ProcessingDocRow[]>();
    for (const d of documents) {
      const list = map.get(d.contactId) ?? [];
      list.push(d);
      map.set(d.contactId, list);
    }
    return map;
  }, [documents]);

  const contactCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts
      .map((contact) => {
        const allDocs = docsByContact.get(contact.id) ?? [];
        const verifiedCount = allDocs.filter(
          (d) => normalizeDocumentStatus(d.status) === "VERIFIED"
        ).length;
        const filesCount = allDocs.filter((d) => Boolean(d.filePath)).length;
        const pendingCount = allDocs.filter((d) => {
          const s = normalizeDocumentStatus(d.status);
          return s === "PENDING" || s === "REQUESTED" || s === "REJECTED";
        }).length;
        return {
          contact,
          docs: allDocs,
          verifiedCount,
          filesCount,
          pendingCount,
        };
      })
      .filter((card) => {
        if (docStatusFilter !== "ALL") {
          const matchesStatus = card.docs.some(
            (d) => normalizeDocumentStatus(d.status) === docStatusFilter
          );
          if (!matchesStatus) return false;
        }
        if (q) {
          const docNames = card.docs.map((d) => `${d.label} ${d.fileName}`).join(" ");
          const hay = `${card.contact.fullName} ${card.contact.email} ${card.contact.applicationType} ${card.contact.country} ${docNames}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.docs.length - a.docs.length);
  }, [contacts, docsByContact, docStatusFilter, search]);

  const storageTone =
    storage.usedPct >= 90
      ? "border-rose-300 bg-rose-50 text-rose-700"
      : storage.usedPct >= 75
      ? "border-amber-300 bg-amber-50 text-amber-800"
      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]";

  return (
    <AppShell requireOpsOrAdminPage>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Documents
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Click any applicant card to view, upload, replace, edit, or download their documents
            </p>
          </div>

          <div
            title={`${storage.fileCount} uploaded file(s) in Supabase Storage (1 GB free quota)`}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-[12.5px] font-medium tabular-nums ${storageTone}`}
          >
            <HardDrive className="h-4 w-4" strokeWidth={1.7} />
            <span>
              {formatBytes(storage.usedBytes)} / 1 GB ({storage.usedPct}%)
            </span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-[280px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.6}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search applicant or document..."
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--brand-blue)]"
              />
            </div>
            <SelectDropdown
              value={docStatusFilter}
              onChange={setDocStatusFilter}
              ariaLabel="Filter by document status"
              size="md"
              options={[
                { value: "ALL", label: "All document statuses" },
                ...DOCUMENT_STATUS_OPTIONS,
              ]}
            />
          </div>
          <span className="tabular-nums text-[12.5px] text-[var(--text-muted)]">
            {contactCards.length} applicant{contactCards.length === 1 ? "" : "s"}
          </span>
        </div>

        {/* Contact Document Cards Grid */}
        {loading ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-14 text-center text-[13px] text-[var(--text-muted)]">
            Loading applicant documents...
          </div>
        ) : contactCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] py-14 text-center text-[13.5px] text-[var(--text-muted)]">
            No applicants match your filter. Add a contact in <strong>Contacts</strong> or sync Sent Mail first.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {contactCards.map(({ contact, docs, verifiedCount, filesCount }) => {
              const progressPct =
                docs.length > 0 ? Math.round((verifiedCount / docs.length) * 100) : 0;

              return (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => setSelectedContactId(contact.id)}
                  className="group flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-all hover:border-[var(--brand-blue)]/50 hover:shadow-[0_4px_14px_rgba(15,23,42,0.06)]"
                >
                  {/* Card Top: Avatar + Name + Arrow */}
                  <div className="flex w-full items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-blue-soft)] text-[13px] font-semibold text-[var(--brand-blue)]">
                        {getInitials(contact.fullName)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand-blue)]">
                          {contact.fullName}
                        </div>
                        <div className="truncate text-[12px] text-[var(--text-muted)]">
                          {contact.applicationType || "Application"}
                          {contact.country ? ` · ${contact.country}` : ""}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className="mt-1 h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--brand-blue)]"
                      strokeWidth={1.8}
                    />
                  </div>

                  {/* Verification Progress */}
                  <div className="mt-4 w-full space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-secondary)] tabular-nums">
                        {docs.length === 0
                          ? "No documents yet"
                          : `${verifiedCount}/${docs.length} verified`}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)] tabular-nums">
                        <Paperclip className="h-3 w-3" />
                        {filesCount} file{filesCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Assigned Documents Preview List */}
                  <div className="mt-4 w-full space-y-2 border-t border-[var(--border-hairline)] pt-3.5">
                    {docs.length === 0 ? (
                      <div className="text-[12.5px] text-[var(--text-muted)]">
                        Click to upload or assign documents
                      </div>
                    ) : (
                      <>
                        {docs.slice(0, 4).map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between gap-2 text-[12.5px]"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-primary)]">
                              <FileText
                                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                                strokeWidth={1.6}
                              />
                              <span className="truncate">{doc.label}</span>
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(
                                doc.status
                              )}`}
                            >
                              {getStatusLabel(doc.status)}
                            </span>
                          </div>
                        ))}
                        {docs.length > 4 && (
                          <div className="pt-0.5 text-[11.5px] font-medium text-[var(--brand-blue)]">
                            +{docs.length - 4} more document{docs.length - 4 === 1 ? "" : "s"}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <ProcessingContactDrawer
        contactId={selectedContactId}
        teamMembers={teamMembers}
        initialTab="documents"
        onClose={() => setSelectedContactId(null)}
        onUpdated={() => loadAll(true)}
      />
    </AppShell>
  );
}
