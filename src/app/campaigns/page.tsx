"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Upload, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CampaignTableSkeleton, KpiStripSkeleton } from "@/components/Skeletons";
import { formatAed, SERVICE_LIST, SERVICES, type ServiceKey } from "@/lib/domain";
import type { CampaignDTO } from "@/types/crm";

const SAMPLE_META_ADS_CSV = `Reporting starts,Reporting ends,Campaign name,Results,Amount spent (AED),Impressions,Reach
2026-10-31,2026-11-29,Student Visa WhatsApp Leads SL Oct 28,51,330.57,91068,66360
2026-10-31,2026-11-29,Portugal Hiring Oct 30 Kerala,261,191.88,50610,28968
2026-10-31,2026-11-29,Albania Hiring Oct 28 UAE,31,161.80,11127,6904
2026-10-31,2026-11-29,Visit Visa From UAE Nov 26,3,84.11,1081,773
2026-10-31,2026-11-29,MASS Company Formation Oct 28 IND,158,1332.92,127833,76006`;

interface CampaignSummary {
  totalSpendAed: number;
  totalMetaResults: number;
  totalCrmLeads: number;
  totalPaidRetainers: number;
  totalRevenueAed: number;
  blendedRoas: number;
  avgCplAed: number;
}

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignDTO[]>([]);
  const [summary, setSummary] = useState<CampaignSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [serviceFilter, setServiceFilter] = useState<ServiceKey | "ALL">("ALL");
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState("");

  const loadCampaigns = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/campaigns");
      const data = await res.json();
      setCampaigns(data.campaigns ?? []);
      setSummary(data.summary ?? null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  async function processCsvText(csvText: string) {
    setImporting(true);
    setImportNotice("");
    try {
      const res = await fetch("/api/import/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "meta_ads", csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportNotice(data.error || "Import failed.");
        return;
      }
      setImportNotice(
        `Imported ${data.importedCount} new, updated ${data.updatedCount} mobility campaigns. Excluded ${data.skippedStartupCount} Startup/Company Formation rows and ${data.skippedZeroSpendCount} zero-spend rows.`
      );
      loadCampaigns();
    } finally {
      setImporting(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        processCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  const filtered = campaigns.filter(
    (c) => serviceFilter === "ALL" || c.service === serviceFilter
  );

  return (
    <AppShell requireAdminPage>
      <div className="mx-auto max-w-[1400px] px-6 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold tracking-[-0.02em]">
              Campaigns & ROI
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Meta Ads and Instagram Reel attribution tied to settled retainers (Startup Services automatically excluded)
            </p>
          </div>
        </div>

        {/* KPI Summary Strip */}
        {loading ? (
          <KpiStripSkeleton count={5} />
        ) : (
        <div className="animate-fade-in mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
            <div className="text-[13px] text-[var(--text-secondary)]">Ad spend</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold">
              {formatAed(summary?.totalSpendAed ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
            <div className="text-[13px] text-[var(--text-secondary)]">Meta results</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold">
              {summary?.totalMetaResults ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
            <div className="text-[13px] text-[var(--text-secondary)]">Avg cost / lead</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold">
              AED {summary?.avgCplAed ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
            <div className="text-[13px] text-[var(--text-secondary)]">Retainer revenue</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold">
              {formatAed(summary?.totalRevenueAed ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4">
            <div className="text-[13px] text-[var(--text-secondary)]">Blended ROAS</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold">
              {summary?.blendedRoas ?? 0}x
            </div>
          </div>
        </div>
        )}

        {/* CSV Importer */}
        <section className="mb-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[16px] font-semibold">Import Meta Ads CSV</h2>
              <p className="text-[13px] text-[var(--text-muted)]">
                Upload a Meta Ads export CSV. Company Formation and zero-spend rows are filtered out automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white hover:opacity-90">
                <Upload className="h-4 w-4" strokeWidth={1.5} />
                <span>{importing ? "Importing..." : "Upload CSV file"}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={importing}
                onClick={() => processCsvText(SAMPLE_META_ADS_CSV)}
                className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[13px] font-medium hover:bg-[var(--bg-subtle)]"
              >
                Load sample Meta Ads CSV
              </button>
            </div>
          </div>

          {importNotice && (
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-ok)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{importNotice}</span>
            </div>
          )}
        </section>

        {/* Campaign Performance Table */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="campaigns-table-title" className="text-[16px] font-semibold">
              Campaign attribution
            </h2>
            <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setServiceFilter("ALL")}
                className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                  serviceFilter === "ALL"
                    ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                All
              </button>
              {SERVICE_LIST.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setServiceFilter(s.key)}
                  className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-all duration-150 ${
                    serviceFilter === s.key
                      ? "bg-[var(--bg-obsidian)] text-white shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="campaigns-table-title"
            className="table-wrapper"
          >
            <table className="min-w-[840px] table-fixed">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-[13px] text-[var(--text-muted)]">
                  <th className="w-[30%] py-2.5 pr-4 font-medium">Campaign</th>
                  <th className="w-[10%] py-2.5 px-3 font-medium">Service</th>
                  <th className="w-[12%] py-2.5 px-3 font-medium">Corridor</th>
                  <th className="w-[10%] py-2.5 px-3 text-right font-medium">Spend</th>
                  <th className="w-[7%] py-2.5 px-3 text-right font-medium">Results</th>
                  <th className="w-[8%] py-2.5 px-3 text-right font-medium">CPL</th>
                  <th className="w-[8%] py-2.5 px-3 text-right font-medium">CRM leads</th>
                  <th className="w-[5%] py-2.5 px-3 text-right font-medium">Paid</th>
                  <th className="w-[10%] py-2.5 pl-3 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              {loading ? (
                <CampaignTableSkeleton rows={7} />
              ) : (
              <tbody
                key={serviceFilter}
                className="animate-fade-in divide-y divide-[var(--border-hairline)] text-[13px]"
              >
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <th className="py-3 pr-4">
                      <div className="font-medium text-[var(--text-primary)]">
                        {c.name}
                      </div>
                      <div className="text-[12px] font-normal text-[var(--text-muted)]">
                        {c.language} · {c.periodLabel}
                      </div>
                    </th>
                    <td data-label="Service" className="py-3 px-3">
                      {SERVICES[c.service].shortLabel}
                    </td>
                    <td data-label="Corridor" className="py-3 px-3">
                      {c.corridor}
                    </td>
                    <td data-label="Spend" className="tabular-nums py-3 px-3 text-right">
                      {formatAed(c.spendAed)}
                    </td>
                    <td data-label="Results" className="tabular-nums py-3 px-3 text-right">
                      {c.resultsCount}
                    </td>
                    <td data-label="CPL" className="tabular-nums py-3 px-3 text-right">
                      {c.cplAed > 0 ? `AED ${c.cplAed}` : "Organic"}
                    </td>
                    <td data-label="CRM leads" className="tabular-nums py-3 px-3 text-right">
                      {c.crmLeadCount}
                    </td>
                    <td data-label="Paid" className="tabular-nums py-3 px-3 text-right">
                      {c.paidRetainers}
                    </td>
                    <td
                      data-label="Revenue"
                      className="tabular-nums py-3 pl-3 text-right font-semibold"
                    >
                      {formatAed(c.revenueAed)}
                    </td>
                  </tr>
                ))}
              </tbody>
              )}
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
