"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trash2, Plus, Send, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LANGUAGES, SERVICE_LIST, SERVICES, type ServiceKey } from "@/lib/domain";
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
  const [rules, setRules] = useState<RoutingRuleRow[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorDTO[]>([]);

  // New rule state
  const [ruleService, setRuleService] = useState("STUDY");
  const [ruleLang, setRuleLang] = useState("English");
  const [ruleAdvisorId, setRuleAdvisorId] = useState<number>(3);

  // Live webhook simulator state
  const [simChannel, setSimChannel] = useState<"meta" | "whatsapp" | "instagram">("whatsapp");
  const [simName, setSimName] = useState("Kavitha Nair");
  const [simPhone, setSimPhone] = useState("+971504829103");
  const [simService, setSimService] = useState<ServiceKey>("WORK");
  const [simLang, setSimLang] = useState("Malayalam");
  const [simCorridor, setSimCorridor] = useState("IND -> PRT");
  const [simResult, setSimResult] = useState<string>("");
  const [sendingSim, setSendingSim] = useState(false);

  const loadAll = useCallback(async () => {
    const [rRes, aRes] = await Promise.all([
      fetch("/api/routing-rules"),
      fetch("/api/advisors"),
    ]);
    const [rJson, aJson] = await Promise.all([rRes.json(), aRes.json()]);
    setRules(rJson.rules ?? []);
    const advs: AdvisorDTO[] = aJson.advisors ?? [];
    setAdvisors(advs);
    if (advs.length > 0 && !advs.some((a) => a.id === ruleAdvisorId)) {
      setRuleAdvisorId(advs[0].id);
    }
  }, [ruleAdvisorId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/routing-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: ruleService,
        language: ruleLang,
        advisorId: Number(ruleAdvisorId),
        priority: 85,
      }),
    });
    loadAll();
  }

  async function handleDeleteRule(id: number) {
    await fetch(`/api/routing-rules?id=${id}`, { method: "DELETE" });
    loadAll();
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
    <AppShell>
      <div className="mx-auto max-w-[1200px] space-y-6 px-6 py-6">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
            Routing, team & webhooks
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Configure language-based lead assignment and live Meta / WhatsApp / Instagram webhooks
          </p>
        </div>

        {/* Smart Routing Rules */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <h2 className="mb-4 text-[16px] font-semibold">Smart lead routing rules</h2>

          <form onSubmit={handleAddRule} className="mb-5 flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Service
              </label>
              <select
                value={ruleService}
                onChange={(e) => setRuleService(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px]"
              >
                <option value="ANY">Any service</option>
                {SERVICE_LIST.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Language
              </label>
              <select
                value={ruleLang}
                onChange={(e) => setRuleLang(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px]"
              >
                <option value="ANY">Any language</option>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                Assign to advisor
              </label>
              <select
                value={ruleAdvisorId}
                onChange={(e) => setRuleAdvisorId(Number(e.target.value))}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px]"
              >
                {advisors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-1.5 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Add rule
            </button>
          </form>

          <div className="divide-y divide-[var(--border-hairline)] text-[13px]">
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
                { label: "Instagram DM Keywords (STUDY, WORK, VISIT, PR)", path: "/api/webhooks/instagram" },
              ].map((ep) => (
                <div
                  key={ep.path}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3"
                >
                  <div className="font-medium text-[var(--text-primary)]">{ep.label}</div>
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
                  <select
                    value={simChannel}
                    onChange={(e) =>
                      setSimChannel(e.target.value as "meta" | "whatsapp" | "instagram")
                    }
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="meta">Meta Lead Ad</option>
                    <option value="instagram">Instagram DM</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                    Service
                  </label>
                  <select
                    value={simService}
                    onChange={(e) => setSimService(e.target.value as ServiceKey)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  >
                    {SERVICE_LIST.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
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
                  <select
                    value={simLang}
                    onChange={(e) => setSimLang(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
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
      </div>
    </AppShell>
  );
}
