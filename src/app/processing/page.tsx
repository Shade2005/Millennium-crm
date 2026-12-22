"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  HardDrive,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import {
  CONTACT_STATUS_OPTIONS,
  formatBytes,
  ProcessingContactDrawer,
  type ProcessingContactRow,
  type ProcessingTeamMember,
} from "@/components/ProcessingContactDrawer";
import { useToast } from "@/components/ToastProvider";

interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
  usedPct: number;
  fileCount: number;
}

function formatDubaiDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getContactStatusPill(status: string): string {
  switch (status) {
    case "NEW":
      return "bg-blue-50 text-blue-700";
    case "IN_PROGRESS":
      return "bg-violet-50 text-violet-700";
    case "DOCS_PENDING":
      return "bg-amber-50 text-amber-800";
    case "SUBMITTED":
      return "bg-sky-50 text-sky-700";
    case "APPROVED":
      return "bg-emerald-50 text-emerald-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

export default function ProcessingContactsPage() {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<ProcessingContactRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<ProcessingTeamMember[]>([]);
  const [storage, setStorage] = useState<StorageUsage>({
    usedBytes: 0,
    limitBytes: 1024 * 1024 * 1024,
    usedPct: 0,
    fileCount: 0,
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [syncingMail, setSyncingMail] = useState(false);

  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  const [addContactOpen, setAddContactOpen] = useState(false);

  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cType, setCType] = useState("Work Permit");
  const [cCountry, setCCountry] = useState("");
  const [savingContact, setSavingContact] = useState(false);

  const loadContacts = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/processing/contacts");
      if (res.ok) {
        const json = await res.json();
        setContacts(json.contacts ?? []);
        if (json.storage) setStorage(json.storage);
        setTeamMembers(json.processingTeam ?? []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContacts();
    const params = new URLSearchParams(window.location.search);
    const idParam = Number(params.get("contactId"));
    if (Number.isInteger(idParam) && idParam > 0) {
      setSelectedContactId(idParam);
    }
  }, [loadContacts]);

  // Auto-sync Sent Mail on load, when switching back to this tab, and every 30s while open
  useEffect(() => {
    let active = true;
    let running = false;

    async function runAutoSync() {
      if (!active || running || document.hidden) return;
      running = true;
      try {
        const res = await fetch("/api/processing/mail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "auto_sync" }),
        });
        if (!res.ok || !active) return;
        const data = await res.json().catch(() => ({}));
        if (data.contactsCreated > 0 || data.emailsLogged > 0) {
          await loadContacts(true);
          if (data.contactsCreated > 0) {
            toast({
              message: `Auto-synced ${data.contactsCreated} new contact(s) from Sent Mail`,
              tone: "success",
            });
          }
        }
      } catch {
        // Silent background sync — ignore transient errors
      } finally {
        running = false;
      }
    }

    runAutoSync();
    const intervalId = window.setInterval(runAutoSync, 30_000);
    const onVisibilityChange = () => {
      if (!document.hidden) runAutoSync();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [loadContacts, toast]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (sourceFilter !== "ALL" && c.source !== sourceFilter) return false;
      if (q) {
        const hay = `${c.fullName} ${c.email} ${c.phone} ${c.country} ${c.applicationType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, statusFilter, sourceFilter, search]);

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
      await loadContacts(true);
    } finally {
      setSyncingMail(false);
    }
  }

  async function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    setSavingContact(true);
    try {
      const res = await fetch("/api/processing/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: cName,
          email: cEmail,
          phone: cPhone,
          applicationType: cType,
          country: cCountry,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not create contact", tone: "danger" });
        return;
      }
      setAddContactOpen(false);
      setCName("");
      setCEmail("");
      setCPhone("");
      setCCountry("");
      toast({ message: `Added ${data.contact.fullName}`, tone: "success" });
      await loadContacts(true);
      setSelectedContactId(data.contact.id);
    } finally {
      setSavingContact(false);
    }
  }

  async function handleDeleteContact(contact: ProcessingContactRow) {
    const confirmed = window.confirm(
      `Delete "${contact.fullName}"? This will permanently remove the contact along with its uploaded documents, tasks, and notes.`
    );
    if (!confirmed) return;

    const res = await fetch(`/api/processing/contacts/${contact.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast({ message: "Could not delete contact", tone: "danger" });
      return;
    }
    if (selectedContactId === contact.id) {
      setSelectedContactId(null);
    }
    toast({ message: `Deleted ${contact.fullName}`, tone: "success" });
    await loadContacts(true);
  }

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
              Contacts
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Applicants and contacts synced from processofficer@millenniumadvisoryservices.com — shared across the processing team
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              title={`${storage.fileCount} uploaded file(s) in Supabase Storage (1 GB free quota)`}
              className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-[12px] font-medium tabular-nums ${storageTone}`}
            >
              <HardDrive className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>
                {formatBytes(storage.usedBytes)} / 1 GB ({storage.usedPct}%)
              </span>
            </div>

            <button
              type="button"
              onClick={() => setAddContactOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-obsidian)] px-4 text-[13px] font-medium text-white hover:opacity-90"
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />
              Add Contact
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="relative min-w-[220px] flex-1 max-w-[340px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.6}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts by name, email, country..."
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--brand-blue)]"
            />
          </div>

          <SelectDropdown
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filter by status"
            size="md"
            options={[
              { value: "ALL", label: "All statuses" },
              ...CONTACT_STATUS_OPTIONS,
            ]}
          />

          <SelectDropdown
            value={sourceFilter}
            onChange={setSourceFilter}
            ariaLabel="Filter by source"
            size="md"
            options={[
              { value: "ALL", label: "All sources" },
              { value: "EMAIL_SYNC", label: "Auto-added (Sent Mail)" },
              { value: "MANUAL", label: "Manual" },
            ]}
          />

          <div className="ml-auto flex items-center gap-2">
            <span className="tabular-nums text-[12.5px] text-[var(--text-muted)]">
              {filteredContacts.length} contact{filteredContacts.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              disabled={syncingMail}
              onClick={handleSyncSentMail}
              title="Refresh contacts & sync Sent Mail"
              aria-label="Refresh contacts and sync Sent Mail"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] shadow-xs transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingMail ? "animate-spin" : ""}`}
                strokeWidth={1.8}
              />
              <span>{syncingMail ? "Syncing..." : "Refresh"}</span>
            </button>
          </div>
        </div>

        {/* Contacts Table */}
        <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          {loading ? (
            <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
              Loading contacts...
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-14 text-center text-[13.5px] text-[var(--text-muted)]">
              No processing contacts yet. Add one manually or click <strong>Sync Sent Mail</strong> after connecting Gmail.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-[12px] font-medium text-[var(--text-muted)]">
                    <th className="py-3 pl-5 pr-4">Applicant / Contact</th>
                    <th className="py-3 px-3">Application</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Docs</th>
                    <th className="py-3 px-3 text-right">Open Tasks</th>
                    <th className="py-3 px-3 text-right">Last Emailed</th>
                    <th className="py-3 pl-2 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13.5px]">
                  {filteredContacts.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedContactId(c.id)}
                      className="cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                    >
                      <td className="py-3.5 pl-5 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {c.fullName}
                          </span>
                          {c.source === "EMAIL_SYNC" && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-medium text-blue-700">
                              Sent Mail
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)]">
                          {c.email}
                          {c.phone ? ` · ${c.phone}` : ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-[var(--text-secondary)]">
                        <div>{c.applicationType || "—"}</div>
                        {c.country && (
                          <div className="text-[11.5px] text-[var(--text-muted)]">
                            {c.country}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${getContactStatusPill(
                            c.status
                          )}`}
                        >
                          {c.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="tabular-nums py-3.5 px-3 text-right text-[var(--text-secondary)]">
                        {c.docCount ? `${c.verifiedDocCount ?? 0}/${c.docCount}` : "0"}
                      </td>
                      <td className="tabular-nums py-3.5 px-3 text-right">
                        {(c.pendingTaskCount ?? 0) > 0 ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-800">
                            {c.pendingTaskCount}
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">0</span>
                        )}
                      </td>
                      <td className="tabular-nums py-3.5 px-3 text-right text-[12.5px] text-[var(--text-muted)]">
                        {formatDubaiDateTime(c.lastEmailedAt)}
                      </td>
                      <td
                        className="py-3.5 pl-2 pr-5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleDeleteContact(c)}
                          aria-label={`Delete ${c.fullName}`}
                          title="Delete contact"
                          className="inline-flex rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-rose-50 hover:text-[var(--status-danger)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add Contact Modal */}
      {addContactOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleCreateContact}
            className="w-full max-w-[460px] space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">Add Processing Contact</h2>
              <button
                type="button"
                onClick={() => setAddContactOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Full Name *</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Hamza Khan"
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Email *</label>
                <input
                  type="email"
                  required
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium">Phone</label>
                  <input
                    type="tel"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="+971..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium">Country</label>
                  <input
                    type="text"
                    value={cCountry}
                    onChange={(e) => setCCountry(e.target.value)}
                    placeholder="e.g. Poland, UK"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Application Type</label>
                <input
                  type="text"
                  value={cType}
                  onChange={(e) => setCType(e.target.value)}
                  placeholder="Work Permit, Study Visa, PR..."
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddContactOpen(false)}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-[13px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingContact}
                className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {savingContact ? "Adding..." : "Add Contact"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ProcessingContactDrawer
        contactId={selectedContactId}
        teamMembers={teamMembers}
        onClose={() => setSelectedContactId(null)}
        onUpdated={() => loadContacts(true)}
      />
    </AppShell>
  );
}
