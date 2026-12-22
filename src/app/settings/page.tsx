"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Trash2,
  Plus,
  Send,
  CheckCircle2,
  Pencil,
  X,
  AlertCircle,
  UserPlus,
  Shield,
  Wifi,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SelectDropdown } from "@/components/SelectDropdown";
import { useToast } from "@/components/ToastProvider";
import {
  SettingsRoutingListSkeleton,
  SettingsTeamTableSkeleton,
} from "@/components/Skeletons";
import { LANGUAGES, SERVICE_LIST, SERVICES, type ServiceKey } from "@/lib/domain";
import { useDialogLightDismiss } from "@/lib/validation";
import type { AdvisorDTO } from "@/types/crm";

interface RoutingRuleRow {
  id: number;
  service: string;
  language: string;
  advisorId: number;
  priority: number;
  active: boolean;
  advisorName: string | null;
}

export default function SettingsPage() {
  const { toast } = useToast();
  const [currentUser, setCurrentUser] = useState<AdvisorDTO | null>(null);
  const [rules, setRules] = useState<RoutingRuleRow[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);
  const [loading, setLoading] = useState(true);

  // Office IP Access Control state
  const [officeIpEnabled, setOfficeIpEnabled] = useState(false);
  const [allowedIps, setAllowedIps] = useState<string[]>([]);
  const [currentDetectedIp, setCurrentDetectedIp] = useState("");
  const [newIpInput, setNewIpInput] = useState("");
  const [savingOfficeAccess, setSavingOfficeAccess] = useState(false);

  // Team member modal state (Add or Edit)
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<AdvisorDTO | null>(null);
  const [mName, setMName] = useState("");
  const [mEmail, setMEmail] = useState("");
  const [mPassword, setMPassword] = useState("");
  const [mRole, setMRole] = useState<"admin" | "advisor" | "ops">("advisor");
  const [mTitle, setMTitle] = useState("Sales Advisor");
  const [mLanguages, setMLanguages] = useState<string[]>([LANGUAGES[0]]);
  const [mServices, setMServices] = useState<ServiceKey[]>([
    "STUDY",
    "WORK",
    "IMMIGRATION",
    "VISIT",
  ]);
  const [mActive, setMActive] = useState(true);
  const [mError, setMError] = useState("");
  const [mSaving, setMSaving] = useState(false);

  const memberDialogRef = useRef<HTMLDialogElement>(null);
  useDialogLightDismiss(memberDialogRef, memberModalOpen, () =>
    setMemberModalOpen(false)
  );

  // New routing rule state
  const [ruleService, setRuleService] = useState("STUDY");
  const [ruleLang, setRuleLang] = useState<string>(LANGUAGES[0]);
  const [ruleAdvisorId, setRuleAdvisorId] = useState<number>(0);

  // Live webhook simulator state
  const [simChannel, setSimChannel] = useState<"meta" | "whatsapp" | "instagram">("whatsapp");
  const [simName, setSimName] = useState("Kavitha Nair");
  const [simPhone, setSimPhone] = useState("+971504829103");
  const [simService, setSimService] = useState<ServiceKey>("WORK");
  const [simLang, setSimLang] = useState("Malayalam");
  const [simCorridor, setSimCorridor] = useState("IND -> PRT");
  const [simResult, setSimResult] = useState<string>("");
  const [sendingSim, setSendingSim] = useState(false);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [rRes, aRes, oRes] = await Promise.all([
        fetch("/api/routing-rules"),
        fetch("/api/advisors?includeInactive=true"),
        fetch("/api/settings/office-access"),
      ]);
      if (oRes.ok) {
        const oJson = await oRes.json();
        setOfficeIpEnabled(Boolean(oJson.enabled));
        setAllowedIps(Array.isArray(oJson.allowedIps) ? oJson.allowedIps : []);
        setCurrentDetectedIp(oJson.currentIp || "");
      }
      if (!rRes.ok || !aRes.ok) return;
      const [rJson, aJson] = await Promise.all([rRes.json(), aRes.json()]);
      setRules(rJson.rules ?? []);
      const advs: AdvisorDTO[] = aJson.advisors ?? [];
      setAdvisors(advs);
      const salesOnly = advs.filter(
        (a) => a.role === "advisor" && a.active !== false
      );
      setRuleAdvisorId((prev) =>
        prev && salesOnly.some((a) => a.id === prev)
          ? prev
          : salesOnly[0]?.id ?? 0
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openAddMember() {
    setEditingMember(null);
    setMName("");
    setMEmail("");
    setMPassword("");
    setMRole("advisor");
    setMTitle("Sales Advisor");
    setMLanguages([LANGUAGES[0]]);
    setMServices(["STUDY", "WORK", "IMMIGRATION", "VISIT"]);
    setMActive(true);
    setMError("");
    setMemberModalOpen(true);
  }

  function openEditMember(member: AdvisorDTO) {
    setEditingMember(member);
    setMName(member.name);
    setMEmail(member.email);
    setMPassword("");
    setMRole(
      member.role === "admin"
        ? "admin"
        : member.role === "ops"
        ? "ops"
        : "advisor"
    );
    setMTitle(member.title);
    setMLanguages(member.languages.length > 0 ? member.languages : ["English"]);
    setMServices(
      member.services.length > 0
        ? member.services
        : ["STUDY", "WORK", "IMMIGRATION", "VISIT"]
    );
    setMActive(member.active !== false);
    setMError("");
    setMemberModalOpen(true);
  }

  function toggleLang(lang: string) {
    setMLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((x) => x !== lang)
          : prev
        : [...prev, lang]
    );
  }

  function toggleService(srv: ServiceKey) {
    setMServices((prev) =>
      prev.includes(srv)
        ? prev.length > 1
          ? prev.filter((x) => x !== srv)
          : prev
        : [...prev, srv]
    );
  }

  async function saveOfficeAccessSettings(
    nextEnabled = officeIpEnabled,
    nextIps = allowedIps
  ) {
    setSavingOfficeAccess(true);
    try {
      const res = await fetch("/api/settings/office-access", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: nextEnabled,
          allowedIps: nextIps,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ message: data.error || "Could not save office access settings", tone: "danger" });
        return;
      }
      setOfficeIpEnabled(Boolean(data.enabled));
      setAllowedIps(data.allowedIps ?? []);
      if (data.currentIp) setCurrentDetectedIp(data.currentIp);
      toast({
        message: data.enabled
          ? "Office IP restriction enabled for Sales Advisors"
          : "Office IP restriction turned off",
        tone: "success",
      });
    } catch {
      toast({ message: "Network error saving office access settings", tone: "danger" });
    } finally {
      setSavingOfficeAccess(false);
    }
  }

  function handleAddIp(ipRaw: string) {
    const clean = ipRaw.trim();
    if (!clean) return;
    if (allowedIps.includes(clean)) {
      toast({ message: `${clean} is already in the allowlist` });
      return;
    }
    const next = [...allowedIps, clean];
    setAllowedIps(next);
    setNewIpInput("");
  }

  function handleRemoveIp(ip: string) {
    setAllowedIps((prev) => prev.filter((x) => x !== ip));
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    setMError("");
    setMSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: mName,
        email: mEmail,
        role: mRole,
        title: mTitle,
        languages: mLanguages,
        services: mServices,
      };
      if (editingMember) {
        payload.active = mActive;
        if (mPassword.trim()) payload.password = mPassword.trim();
        const res = await fetch(`/api/advisors/${editingMember.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setMError(data.error || "Could not update user.");
          return;
        }
      } else {
        payload.password = mPassword;
        const res = await fetch("/api/advisors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setMError(data.error || "Could not create user.");
          return;
        }
      }

      setMemberModalOpen(false);
      toast({
        message: editingMember
          ? `Updated team member ${mName.trim()}`
          : `Added team member ${mName.trim()}`,
        tone: "success",
      });
      await loadAll(true);
    } catch {
      setMError("Network error saving team member.");
    } finally {
      setMSaving(false);
    }
  }

  async function handleDeleteMember(member: AdvisorDTO) {
    if (
      !window.confirm(
        `Delete ${member.name} (${member.email})? Their assigned leads will be unassigned.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/advisors/${member.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ message: data.error || "Could not delete user.", tone: "danger" });
        return;
      }
      toast({ message: `Deleted ${member.name}`, tone: "success" });
      loadAll(true);
    } catch {
      toast({ message: "Network error deleting user.", tone: "danger" });
    }
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    if (!ruleAdvisorId) return;
    try {
      const res = await fetch("/api/routing-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: ruleService,
          language: ruleLang,
          advisorId: Number(ruleAdvisorId),
          priority: 85,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({
          message: data.error || "Could not add routing rule",
          tone: "danger",
        });
        return;
      }
      const advName =
        advisors.find((a) => String(a.id) === String(ruleAdvisorId))?.name || "advisor";
      toast({
        message: `Added rule: ${ruleService} · ${ruleLang} → ${advName}`,
        tone: "success",
      });
      loadAll(true);
    } catch {
      toast({ message: "Network error adding routing rule", tone: "danger" });
    }
  }

  async function handleDeleteRule(id: number) {
    try {
      const res = await fetch(`/api/routing-rules?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({
          message: data.error || "Could not delete routing rule",
          tone: "danger",
        });
        return;
      }
      toast({ message: "Routing rule deleted", tone: "success" });
      loadAll(true);
    } catch {
      toast({ message: "Network error deleting routing rule", tone: "danger" });
    }
  }

  async function handleSimulateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setSendingSim(true);
    setSimResult("");
    try {
      const endpoint = `/api/webhooks/${simChannel}`;
      const payload =
        simChannel === "instagram"
          ? {
              fullName: simName,
              phone: simPhone,
              keyword: SERVICES[simService].keyword,
              service: simService,
              corridor: simCorridor,
              language: simLang,
            }
          : {
              fullName: simName,
              phone: simPhone,
              service: simService,
              corridor: simCorridor,
              language: simLang,
              campaignName: `${SERVICES[simService].shortLabel} ${simLang} Live Test`,
              message: `Inbound ${simChannel} test inquiry for ${simCorridor}`,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.lead) {
        const assigned = advisors.find((a) => a.id === data.lead.assignedAdvisorId);
        setSimResult(
          `Created case #${data.lead.id} (${data.lead.fullName}) and auto-routed to ${assigned?.name || "advisor"}.`
        );
      } else {
        setSimResult(data.error || "Webhook test failed.");
      }
    } finally {
      setSendingSim(false);
    }
  }

  return (
    <AppShell requireAdminPage onUserLoaded={setCurrentUser}>
      <div className="mx-auto max-w-[1200px] space-y-6 px-6 py-6">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
            Team, routing & webhooks
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Manage Admins and Sales Advisors, configure language routing, and connect live lead webhooks
          </p>
        </div>

        {/* Team & User Management (Admin CRUD) */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold">Team & user roles</h2>
              <p className="text-[13px] text-[var(--text-muted)]">
                Admins have full access across all leads, campaigns, and team settings. Sales Advisors only see their own assigned leads.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddMember}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white hover:opacity-90"
            >
              <UserPlus className="h-4 w-4" strokeWidth={1.5} />
              Add team member
            </button>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Team members table"
            className="table-wrapper"
          >
            <table>
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-[13px] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-medium">Member</th>
                  <th className="py-2.5 px-3 font-medium">Role</th>
                  <th className="py-2.5 px-3 font-medium">Languages</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              {loading ? (
                <SettingsTeamTableSkeleton rows={5} />
              ) : (
              <tbody className="animate-fade-only divide-y divide-[var(--border-hairline)] text-[13px]">
                {advisors.map((member) => {
                  const isSelf = currentUser?.id === member.id;
                  return (
                    <tr key={member.id}>
                      <th className="py-3 pr-4">
                        <div className="font-medium text-[var(--text-primary)]">
                          {member.name}
                          {isSelf && (
                            <span className="ml-2 text-[12px] font-normal text-[var(--text-muted)]">
                              (you)
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-normal text-[var(--text-muted)]">
                          {member.email} · {member.title}
                        </div>
                      </th>
                      <td data-label="Role" className="py-3 px-3 font-medium">
                        {member.role === "admin"
                          ? "Admin"
                          : member.role === "ops"
                          ? "Processing Team"
                          : "Sales Advisor"}
                      </td>
                      <td
                        data-label="Languages"
                        className="py-3 px-3 text-[var(--text-secondary)]"
                      >
                        {member.languages.join(", ")}
                      </td>
                      <td data-label="Status" className="py-3 px-3">
                        <span
                          className={
                            member.active !== false
                              ? "text-[var(--status-ok)]"
                              : "text-[var(--text-muted)]"
                          }
                        >
                          {member.active !== false ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td data-label="Actions" className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditMember(member)}
                            aria-label={`Edit ${member.name}`}
                            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <Pencil className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member)}
                              aria-label={`Delete ${member.name}`}
                              className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--status-danger)]"
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              )}
            </table>
          </div>
        </section>

        {/* Smart Routing Rules */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <h2 className="mb-4 text-[16px] font-semibold">Smart lead routing rules</h2>

          <form onSubmit={handleAddRule} className="mb-5 flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Service
              </label>
              <SelectDropdown
                value={ruleService}
                onChange={setRuleService}
                ariaLabel="Routing rule service"
                size="md"
                options={[
                  { value: "ANY", label: "Any service" },
                  ...SERVICE_LIST.map((s) => ({ value: s.key, label: s.label })),
                ]}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Language
              </label>
              <SelectDropdown
                value={ruleLang}
                onChange={setRuleLang}
                ariaLabel="Routing rule language"
                size="md"
                options={[
                  { value: "ANY", label: "Any language" },
                  ...LANGUAGES.map((l) => ({ value: l, label: l })),
                ]}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Assign to advisor
              </label>
              <SelectDropdown
                value={String(ruleAdvisorId)}
                onChange={(val) => setRuleAdvisorId(Number(val))}
                ariaLabel="Routing rule advisor"
                size="md"
                options={advisors
                  .filter((a) => a.role === "advisor" && a.active !== false)
                  .map((a) => ({
                    value: String(a.id),
                    label: a.name,
                    dotColor: a.avatarColor,
                  }))}
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Add rule
            </button>
          </form>

          {loading ? (
            <SettingsRoutingListSkeleton rows={4} />
          ) : (
          <div className="animate-fade-only divide-y divide-[var(--border-hairline)] text-[13px]">
            {rules.map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium text-[var(--text-primary)]">
                    {r.service === "ANY"
                      ? "Any service"
                      : SERVICES[r.service as ServiceKey]?.label || r.service}
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-secondary)]">
                    {r.language === "ANY" ? "Any language" : r.language}
                  </span>
                  <span className="text-[var(--text-muted)]">→</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {r.advisorName || "Unassigned"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(r.id)}
                  aria-label="Delete rule"
                  className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--status-danger)]"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
          )}
        </section>

        {/* Webhook Endpoints + Live Simulator */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <h2 className="mb-3 text-[16px] font-semibold">Webhook endpoints</h2>
            <p className="mb-4 text-[13px] text-[var(--text-muted)]">
              Connect Meta Lead Ads, WhatsApp Business Cloud API, or ManyChat IG DM automation directly to these JSON POST routes.
            </p>
            <div className="space-y-3 text-[13px]">
              {[
                { label: "Meta Lead Ads", path: "/api/webhooks/meta" },
                { label: "WhatsApp Cloud API", path: "/api/webhooks/whatsapp" },
                {
                  label: "Instagram DM Keywords (STUDY, WORK, VISIT, PR)",
                  path: "/api/webhooks/instagram",
                },
              ].map((ep) => (
                <div
                  key={ep.path}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3"
                >
                  <div className="font-medium text-[var(--text-primary)]">
                    {ep.label}
                  </div>
                  <code className="mt-1 block text-[12px] text-[var(--text-secondary)]">
                    POST {ep.path}
                  </code>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
            <h2 className="mb-3 text-[16px] font-semibold">Send live test lead</h2>
            <form onSubmit={handleSimulateWebhook} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Channel
                  </label>
                  <SelectDropdown
                    value={simChannel}
                    onChange={(val) =>
                      setSimChannel(val as "meta" | "whatsapp" | "instagram")
                    }
                    ariaLabel="Test webhook channel"
                    size="md"
                    fullWidth
                    options={[
                      { value: "whatsapp", label: "WhatsApp" },
                      { value: "meta", label: "Meta Lead Ad" },
                      { value: "instagram", label: "Instagram DM" },
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Service
                  </label>
                  <SelectDropdown
                    value={simService}
                    onChange={(val) => setSimService(val as ServiceKey)}
                    ariaLabel="Test webhook service"
                    size="md"
                    fullWidth
                    options={SERVICE_LIST.map((s) => ({
                      value: s.key,
                      label: s.label,
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Client name
                  </label>
                  <input
                    type="text"
                    required
                    value={simName}
                    onChange={(e) => setSimName(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Language
                  </label>
                  <SelectDropdown
                    value={simLang}
                    onChange={setSimLang}
                    ariaLabel="Test webhook language"
                    size="md"
                    fullWidth
                    options={LANGUAGES.map((l) => ({ value: l, label: l }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Corridor
                  </label>
                  <input
                    type="text"
                    value={simCorridor}
                    onChange={(e) => setSimCorridor(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={sendingSim}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                {sendingSim ? "Sending..." : "Trigger webhook & auto-route"}
              </button>

              {simResult && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--status-ok-bg)] px-3 py-2 text-[13px] text-[var(--status-ok)]">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    {simResult}
                  </span>
                  <Link href="/pipeline" className="font-medium underline">
                    View board
                  </Link>
                </div>
              )}
            </form>
          </section>
        </div>

        {/* Office IP Access Control */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]">
                <Shield className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold">
                  Office IP access control
                </h2>
                <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                  Restrict Sales Advisors to the Millennium Advisory office Wi-Fi IP. Admins and Meta Lead Ads webhooks are always exempt.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={officeIpEnabled}
              onClick={() => setOfficeIpEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
                officeIpEnabled
                  ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  officeIpEnabled ? "bg-[var(--status-ok)]" : "bg-[var(--text-muted)]"
                }`}
              />
              {officeIpEnabled ? "Enabled for Sales" : "Disabled"}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-band)] px-3.5 py-2.5 text-[13px]">
                <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                  <Wifi className="h-4 w-4 text-[var(--brand-blue)]" strokeWidth={1.6} />
                  <span>Your current IP:</span>
                  <code className="tabular-nums rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[var(--text-primary)]">
                    {currentDetectedIp || "Detecting..."}
                  </code>
                </span>
                {currentDetectedIp && (
                  <button
                    type="button"
                    onClick={() => handleAddIp(currentDetectedIp)}
                    className="rounded-lg bg-[var(--brand-blue)] px-2.5 py-1 text-[12px] font-medium text-white hover:bg-[var(--brand-blue-hover)]"
                  >
                    + Add my current IP
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newIpInput}
                  onChange={(e) => setNewIpInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddIp(newIpInput);
                    }
                  }}
                  placeholder="Enter office public IP (e.g. 94.200.123.45)"
                  aria-label="Add office IP address"
                  className="tabular-nums flex-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] outline-none focus:border-[var(--brand-blue)]"
                />
                <button
                  type="button"
                  onClick={() => handleAddIp(newIpInput)}
                  disabled={!newIpInput.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Add IP
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[12px] font-medium text-[var(--text-muted)]">
                Allowed office IPs ({allowedIps.length})
              </div>
              {allowedIps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3.5 py-3 text-[13px] text-[var(--text-muted)]">
                  No office IPs added yet. Click <strong>+ Add my current IP</strong> when you’re on the office Wi-Fi.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {allowedIps.map((ip) => (
                    <span
                      key={ip}
                      className="tabular-nums inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[13px] font-medium text-[var(--text-primary)]"
                    >
                      <span>{ip}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveIp(ip)}
                        aria-label={`Remove ${ip}`}
                        className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      >
                        <X className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingOfficeAccess}
                  onClick={() => saveOfficeAccessSettings()}
                  className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-1.5 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {savingOfficeAccess ? "Saving..." : "Save access settings"}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Add / Edit Team Member Dialog */}
      <dialog
        ref={memberDialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        aria-labelledby="member-dialog-title"
        className="modal-dialog m-auto w-[min(520px,94vw)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <h2 id="member-dialog-title" className="text-[18px] font-semibold">
            {editingMember ? `Edit ${editingMember.name}` : "Add team member"}
          </h2>
          <button
            type="button"
            onClick={() => setMemberModalOpen(false)}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSaveMember} className="space-y-4 px-6 py-5">
          {mError && (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{mError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[13px] font-medium">Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[13px] font-medium">Work email</label>
              <input
                type="email"
                required
                value={mEmail}
                onChange={(e) => setMEmail(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[13px] font-medium">Role</label>
              <SelectDropdown
                value={mRole}
                onChange={(val) => {
                  const nextRole = val as "admin" | "advisor" | "ops";
                  setMRole(nextRole);
                  if (!editingMember) {
                    setMTitle(
                      nextRole === "admin"
                        ? "Admin"
                        : nextRole === "ops"
                        ? "Processing Specialist"
                        : "Sales Advisor"
                    );
                  }
                }}
                ariaLabel="Team member role"
                size="lg"
                fullWidth
                options={[
                  { value: "advisor", label: "Sales Advisor" },
                  { value: "ops", label: "Processing Team" },
                  { value: "admin", label: "Admin" },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-[13px] font-medium">Title</label>
              <input
                type="text"
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium">
              {editingMember ? "Reset password (leave blank to keep current)" : "Password"}
            </label>
            <input
              type="password"
              required={!editingMember}
              minLength={6}
              value={mPassword}
              onChange={(e) => setMPassword(e.target.value)}
              placeholder={editingMember ? "Leave blank to keep existing" : "At least 6 characters"}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-[13px] font-medium">Languages</span>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((lang) => {
                const selected = mLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLang(lang)}
                    className={`rounded-lg border px-2.5 py-1 text-[13px] ${
                      selected
                        ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                        : "border-[var(--border-strong)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[13px] font-medium">Services handled</span>
            <div className="flex flex-wrap gap-1.5">
              {SERVICE_LIST.map((srv) => {
                const selected = mServices.includes(srv.key);
                return (
                  <button
                    key={srv.key}
                    type="button"
                    onClick={() => toggleService(srv.key)}
                    className={`rounded-lg border px-2.5 py-1 text-[13px] ${
                      selected
                        ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                        : "border-[var(--border-strong)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {srv.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {editingMember && currentUser?.id !== editingMember.id && (
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={mActive}
                onChange={(e) => setMActive(e.target.checked)}
              />
              <span>Account active (uncheck to revoke sign-in access)</span>
            </label>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={() => setMemberModalOpen(false)}
              className="rounded-lg border border-[var(--border-strong)] px-4 py-2 text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mSaving}
              className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[14px] font-medium text-white disabled:opacity-50"
            >
              {mSaving ? "Saving..." : editingMember ? "Save changes" : "Create user"}
            </button>
          </div>
        </form>
      </dialog>
    </AppShell>
  );
}
