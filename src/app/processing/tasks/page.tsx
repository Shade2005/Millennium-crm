"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Check,
  Clock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import { DateTimePicker } from "@/components/DateTimePicker";
import {
  ProcessingContactDrawer,
  type ProcessingContactRow,
  type ProcessingTaskRow,
  type ProcessingTeamMember,
} from "@/components/ProcessingContactDrawer";
import { useToast } from "@/components/ToastProvider";
import { useLiveClock } from "@/lib/useLiveSla";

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

export default function ProcessingTasksPage() {
  const { toast } = useToast();
  const nowMs = useLiveClock(30_000);

  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<ProcessingTaskRow[]>([]);
  const [contacts, setContacts] = useState<ProcessingContactRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<ProcessingTeamMember[]>([]);

  const [search, setSearch] = useState("");
  const [checkingReminders, setCheckingReminders] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  const [addTaskOpen, setAddTaskOpen] = useState(false);

  const [tTitle, setTTitle] = useState("");
  const [tDesc, setTDesc] = useState("");
  const [tDeadline, setTDeadline] = useState<string | null>(null);
  const [tContactId, setTContactId] = useState<string>("");
  const [tContactQuery, setTContactQuery] = useState("");
  const [tContactDropdownOpen, setTContactDropdownOpen] = useState(false);
  const [tAssigneeId, setTAssigneeId] = useState<string>("");
  const [tNotifyEmails, setTNotifyEmails] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [tRes, cRes] = await Promise.all([
        fetch("/api/processing/tasks"),
        fetch("/api/processing/contacts"),
      ]);
      if (tRes.ok) {
        const tJson = await tRes.json();
        setTasks(tJson.tasks ?? []);
      }
      if (cRes.ok) {
        const cJson = await cRes.json();
        setContacts(cJson.contacts ?? []);
        setTeamMembers(cJson.processingTeam ?? []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Automatically check & send due task deadline reminder emails while Tasks page is open
  useEffect(() => {
    let active = true;
    let running = false;

    async function checkReminders() {
      if (!active || running || document.hidden) return;
      running = true;
      try {
        const res = await fetch("/api/processing/mail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check_reminders" }),
        });
        if (!res.ok || !active) return;
        const data = await res.json().catch(() => ({}));
        if (data.sent > 0) {
          toast({
            message: `Sent ${data.sent} due task reminder email(s)`,
            tone: "success",
          });
          await loadAll(true);
        }
      } catch {
        // Silent background check
      } finally {
        running = false;
      }
    }

    checkReminders();
    const intervalId = window.setInterval(checkReminders, 30_000);
    const onVisibility = () => {
      if (!document.hidden) checkReminders();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadAll, toast]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((t) => {
      const hay = `${t.title} ${t.description} ${t.contactName || ""} ${t.assignedToName || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [tasks, search]);

  const taskBuckets = useMemo(() => {
    const pending = filteredTasks.filter((t) => t.status === "PENDING");
    const completed = filteredTasks.filter((t) => t.status === "COMPLETED");
    const overdue: ProcessingTaskRow[] = [];
    const upcoming: ProcessingTaskRow[] = [];
    for (const t of pending) {
      const ms = new Date(t.deadlineAt).getTime();
      if (nowMs > 0 && ms < nowMs) overdue.push(t);
      else upcoming.push(t);
    }
    return { overdue, upcoming, completed };
  }, [filteredTasks, nowMs]);

  async function handleCheckRemindersNow() {
    setCheckingReminders(true);
    try {
      const res = await fetch("/api/processing/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_reminders" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Failed checking reminders", tone: "danger" });
        return;
      }
      toast({
        message:
          data.sent > 0
            ? `Sent ${data.sent} deadline reminder email(s)`
            : `Checked ${data.checked} due task(s) — no unsent reminders due right now`,
        tone: data.errors?.length ? "danger" : "success",
      });
      await loadAll(true);
    } finally {
      setCheckingReminders(false);
    }
  }

  const filteredTaskContacts = useMemo(() => {
    const q = tContactQuery.trim().toLowerCase();
    if (!q) return contacts.slice(0, 40);
    return contacts
      .filter((c) => {
        const hay = `${c.fullName} ${c.email}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 40);
  }, [contacts, tContactQuery]);

  const trimmedContactQuery = tContactQuery.trim();
  const isValidNewContactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    trimmedContactQuery.toLowerCase()
  );
  const hasExactContactMatch = contacts.some(
    (c) => c.email.toLowerCase() === trimmedContactQuery.toLowerCase()
  );

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!tTitle.trim() || !tDeadline) return;
    if (!tContactId && trimmedContactQuery && !isValidNewContactEmail) {
      toast({
        message: "Pick an existing contact from the dropdown or enter a valid email to create a new one.",
        tone: "danger",
      });
      return;
    }
    setSavingTask(true);
    try {
      const res = await fetch("/api/processing/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tTitle.trim(),
          description: tDesc.trim(),
          deadlineAt: tDeadline,
          contactId: tContactId ? Number(tContactId) : null,
          contactEmail: !tContactId && isValidNewContactEmail ? trimmedContactQuery : "",
          assignedToAdvisorId: tAssigneeId ? Number(tAssigneeId) : null,
          notifyEmails: tNotifyEmails.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ message: data.error || "Could not create task", tone: "danger" });
        return;
      }
      setAddTaskOpen(false);
      setTTitle("");
      setTDesc("");
      setTDeadline(null);
      setTContactId("");
      setTContactQuery("");
      setTContactDropdownOpen(false);
      setTAssigneeId("");
      setTNotifyEmails("");
      toast({
        message: data.createdContact
          ? `Task created & new contact ${data.createdContact.email} added — both processing logins will be notified`
          : "Task created — synced & notifies both processing logins by default",
        tone: "success",
      });
      await loadAll(true);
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
    await loadAll(true);
  }

  async function handleDeleteTask(taskId: number) {
    await fetch(`/api/processing/tasks/${taskId}`, { method: "DELETE" });
    toast({ message: "Task deleted", tone: "default" });
    await loadAll(true);
  }

  return (
    <AppShell requireOpsOrAdminPage>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Tasks & Deadlines
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Create shared processing tasks with automatic email reminders when deadlines approach
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={checkingReminders}
              onClick={handleCheckRemindersNow}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <Bell className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>{checkingReminders ? "Checking..." : "Send Due Reminders Now"}</span>
            </button>

            <button
              type="button"
              onClick={() => setAddTaskOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-obsidian)] px-4 text-[13px] font-medium text-white hover:opacity-90"
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />
              New Task
            </button>
          </div>
        </div>

        {/* Summary & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-medium text-rose-700 tabular-nums">
              {taskBuckets.overdue.length} Overdue
            </span>
            <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-medium text-blue-700 tabular-nums">
              {taskBuckets.upcoming.length} Upcoming
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-600 tabular-nums">
              {taskBuckets.completed.length} Completed
            </span>
          </div>

          <div className="relative w-full max-w-[280px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.6}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks or contacts..."
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--brand-blue)]"
            />
          </div>
        </div>

        {/* Tasks List */}
        {loading ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-14 text-center text-[13px] text-[var(--text-muted)]">
            Loading tasks...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] py-14 text-center text-[13.5px] text-[var(--text-muted)]">
            No processing tasks yet. Click <strong>New Task</strong> (e.g. &quot;Contact Hamza&quot;) to set a deadline with automatic email reminders.
          </div>
        ) : (
          <div className="space-y-5">
            {[
              { title: "Overdue", accent: "text-rose-600", rows: taskBuckets.overdue },
              { title: "Upcoming", accent: "text-[var(--brand-blue)]", rows: taskBuckets.upcoming },
              { title: "Completed", accent: "text-[var(--text-muted)]", rows: taskBuckets.completed },
            ]
              .filter((g) => g.rows.length > 0)
              .map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`text-[12px] font-semibold uppercase tracking-wider ${group.accent}`}>
                      {group.title}
                    </span>
                    <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                    <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                      {group.rows.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {group.rows.map((task) => {
                      const done = task.status === "COMPLETED";
                      return (
                        <div
                          key={task.id}
                          className={`flex flex-col gap-3 rounded-2xl border bg-[var(--bg-canvas)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                            group.title === "Overdue"
                              ? "border-rose-200"
                              : "border-[var(--border-hairline)]"
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[14.5px] font-semibold ${
                                  done ? "line-through text-[var(--text-muted)]" : ""
                                }`}
                              >
                                {task.title}
                              </span>
                              {task.contactId && task.contactName && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedContactId(task.contactId)}
                                  className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                                >
                                  {task.contactName}
                                </button>
                              )}
                              {task.reminderSentAt ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  Email reminder sent ✓
                                </span>
                              ) : !done ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                  Email reminder scheduled
                                </span>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-muted)]">
                              <span
                                className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                                  group.title === "Overdue" ? "text-rose-600" : ""
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" />
                                Due {formatDubaiDateTime(task.deadlineAt)}
                              </span>
                              <span>· Assigned: {task.assignedToName || "Processing Team (Both)"}</span>
                              {task.notifyEmails && <span>· Notify: {task.notifyEmails}</span>}
                            </div>

                            {task.description && (
                              <p className="whitespace-pre-wrap text-[13px] text-[var(--text-secondary)]">
                                {task.description}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleTask(task)}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${
                                done
                                  ? "border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                                  : "bg-emerald-600 text-white hover:bg-emerald-700"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                              {done ? "Reopen" : "Mark Done"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(task.id)}
                              title="Delete task"
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Add Task Modal */}
      {addTaskOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-[480px] space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">New Processing Task</h2>
              <button
                type="button"
                onClick={() => setAddTaskOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Task Title *</label>
                <input
                  type="text"
                  required
                  value={tTitle}
                  onChange={(e) => setTTitle(e.target.value)}
                  placeholder='e.g. Contact Hamza'
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13.5px]"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium">
                    Deadline Date & Time *
                  </label>
                  <DateTimePicker
                    mode="datetime"
                    value={tDeadline}
                    placeholder="Pick deadline..."
                    onChange={setTDeadline}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium">Assign To</label>
                  <SelectDropdown
                    value={tAssigneeId}
                    onChange={setTAssigneeId}
                    ariaLabel="Assign task"
                    size="md"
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
              <div className="relative">
                <label className="mb-1 block text-[12px] font-medium">
                  Link to Contact (search existing or enter new email)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={tContactQuery}
                    onFocus={() => setTContactDropdownOpen(true)}
                    onBlur={() => window.setTimeout(() => setTContactDropdownOpen(false), 150)}
                    onChange={(e) => {
                      setTContactQuery(e.target.value);
                      setTContactId("");
                      setTContactDropdownOpen(true);
                    }}
                    placeholder="Type name or email (auto-creates if new)..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 pr-8 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                  />
                  {(tContactId || tContactQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTContactId("");
                        setTContactQuery("");
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                      title="Clear contact"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {tContactDropdownOpen && (
                  <div className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 shadow-xl">
                    {filteredTaskContacts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setTContactId(String(c.id));
                          setTContactQuery(`${c.fullName} (${c.email})`);
                          setTContactDropdownOpen(false);
                        }}
                        className="flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {c.fullName}
                        </span>
                        <span className="text-[11.5px] text-[var(--text-muted)]">
                          {c.email}
                        </span>
                      </button>
                    ))}

                    {trimmedContactQuery && isValidNewContactEmail && !hasExactContactMatch && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setTContactId("");
                          setTContactQuery(trimmedContactQuery);
                          setTContactDropdownOpen(false);
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg bg-blue-50 px-2.5 py-2 text-left text-[12.5px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span>Create &amp; link new contact: {trimmedContactQuery}</span>
                      </button>
                    )}

                    {filteredTaskContacts.length === 0 &&
                      (!trimmedContactQuery || !isValidNewContactEmail) && (
                        <div className="px-3 py-2.5 text-[12px] text-[var(--text-muted)]">
                          {trimmedContactQuery
                            ? "No match — enter a full email address to auto-create a new contact."
                            : "No contacts yet — type an email address to create one."}
                        </div>
                      )}
                  </div>
                )}

                {tContactId ? (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700">
                    Linked to existing contact.
                  </p>
                ) : isValidNewContactEmail && !hasExactContactMatch ? (
                  <p className="mt-1 text-[11px] font-medium text-blue-700">
                    Will create a new contact for {trimmedContactQuery} and link it to this task.
                  </p>
                ) : null}
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">
                  Extra Notification Emails (optional, comma-separated)
                </label>
                <input
                  type="text"
                  value={tNotifyEmails}
                  onChange={(e) => setTNotifyEmails(e.target.value)}
                  placeholder="Optional extra recipients"
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13px]"
                />
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Both <strong>processing@</strong> and <strong>processofficer@</strong> are synced and notified by default.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Notes</label>
                <textarea
                  rows={2}
                  value={tDesc}
                  onChange={(e) => setTDesc(e.target.value)}
                  placeholder="Optional details included in the deadline reminder email..."
                  className="w-full resize-y rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[13px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddTaskOpen(false)}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-[13px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTask || !tTitle.trim() || !tDeadline}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40"
              >
                <Bell className="h-3.5 w-3.5" />
                {savingTask ? "Creating..." : "Create Task"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ProcessingContactDrawer
        contactId={selectedContactId}
        teamMembers={teamMembers}
        onClose={() => setSelectedContactId(null)}
        onUpdated={() => loadAll(true)}
      />
    </AppShell>
  );
}
