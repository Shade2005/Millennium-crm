"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CreditCard,
  RefreshCw,
  Trash2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { DateTimePicker } from "@/components/DateTimePicker";
import { SelectDropdown } from "@/components/SelectDropdown";
import { useToast } from "@/components/ToastProvider";
import { formatAed, PAYMENT_MODES } from "@/lib/domain";
import type { PaymentInstallmentDTO } from "@/types/crm";

interface DraftInstallment {
  label: string;
  amountAed: string;
  dueDate: string;
  status: "PENDING" | "PAID";
  paymentMode: string;
  reference: string;
}

function defaultLabel(idx: number, total: number): string {
  if (total === 1) return "Full Payment";
  const ord = ["1st", "2nd", "3rd", "4th", "5th"];
  const prefix = ord[idx] || `${idx + 1}th`;
  if (idx === 0) return `${prefix} Installment (Retainer)`;
  if (idx === total - 1) return `${prefix} Installment (Final)`;
  return `${prefix} Installment`;
}

function buildEvenDrafts(totalAed: number, splitCount: number): DraftInstallment[] {
  const safeTotal = Math.max(0, Math.round(totalAed));
  const base = Math.floor(safeTotal / splitCount);
  const remainder = safeTotal - base * splitCount;
  return Array.from({ length: splitCount }, (_, idx) => {
    const val = idx === 0 ? base + remainder : base;
    return {
      label: defaultLabel(idx, splitCount),
      amountAed: val > 0 ? String(val) : "",
      dueDate: "",
      status: "PENDING",
      paymentMode: "",
      reference: "",
    };
  });
}

function getDubaiTodayKey(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

interface PaymentPlanPanelProps {
  leadId: number;
  installments: PaymentInstallmentDTO[];
  fallbackTotalAed?: number;
  onChanged: (
    nextInstallments: PaymentInstallmentDTO[],
    totals?: { retainerPaidAed: number; dealValueAed: number }
  ) => void;
}

export function PaymentPlanPanel({
  leadId,
  installments,
  fallbackTotalAed = 0,
  onChanged,
}: PaymentPlanPanelProps) {
  const { toast } = useToast();
  const [rebuilding, setRebuilding] = useState(false);
  const [totalInput, setTotalInput] = useState<string>(
    fallbackTotalAed > 0 ? String(fallbackTotalAed) : ""
  );
  const [splitCount, setSplitCount] = useState<number>(2);
  const [drafts, setDrafts] = useState<DraftInstallment[]>(() =>
    buildEvenDrafts(fallbackTotalAed, 2)
  );
  const [savingPlan, setSavingPlan] = useState(false);

  // Local editable state for saved installments so user toggles Mark Paid / Mode / Due Date and clicks "Save payment"
  const [savedEdits, setSavedEdits] = useState<
    Record<
      number,
      {
        status: "PENDING" | "PAID";
        dueDate: string;
        paymentMode: string;
        reference: string;
      }
    >
  >({});

  const [todayKey, setTodayKey] = useState<string>("");
  useEffect(() => {
    setTodayKey(getDubaiTodayKey());
  }, []);

  // Sync local edits whenever server installments refresh
  useEffect(() => {
    const next: typeof savedEdits = {};
    for (const inst of installments) {
      next[inst.id] = {
        status: inst.status,
        dueDate: inst.dueDate || "",
        paymentMode: inst.paymentMode || "",
        reference: inst.reference || "",
      };
    }
    setSavedEdits(next);
  }, [installments]);

  const showBuilder = installments.length === 0 || rebuilding;

  const hasSavedDirty = useMemo(() => {
    return installments.some((inst) => {
      const edit = savedEdits[inst.id];
      if (!edit) return false;
      return (
        edit.status !== inst.status ||
        edit.dueDate !== (inst.dueDate || "") ||
        edit.paymentMode !== (inst.paymentMode || "") ||
        edit.reference !== (inst.reference || "")
      );
    });
  }, [installments, savedEdits]);

  const summary = useMemo(() => {
    let totalAed = 0;
    let paidAed = 0;
    let pendingAed = 0;
    let paidCount = 0;
    for (const item of installments) {
      const effStatus = savedEdits[item.id]?.status ?? item.status;
      totalAed += item.amountAed;
      if (effStatus === "PAID") {
        paidAed += item.amountAed;
        paidCount += 1;
      } else {
        pendingAed += item.amountAed;
      }
    }
    const pct = totalAed > 0 ? Math.round((paidAed / totalAed) * 100) : 0;
    return { totalAed, paidAed, pendingAed, paidCount, pct };
  }, [installments, savedEdits]);

  const totalAedNum = Math.max(0, Math.round(Number(totalInput) || 0));
  const hasValidTotal = totalAedNum > 0;

  const draftSum = useMemo(
    () => drafts.reduce((sum, d) => sum + (Number(d.amountAed) || 0), 0),
    [drafts]
  );
  const diffFromTotal = draftSum - totalAedNum;
  const sumMatchesTotal = hasValidTotal && diffFromTotal === 0;

  function handleAutoBalance() {
    if (!hasValidTotal || drafts.length === 0) return;
    setDrafts((cur) => {
      if (cur.length === 1) {
        return [{ ...cur[0], amountAed: String(totalAedNum) }];
      }
      const othersSum = cur
        .slice(0, -1)
        .reduce((s, item) => s + Math.max(0, Number(item.amountAed) || 0), 0);
      if (othersSum <= totalAedNum) {
        return cur.map((item, i) =>
          i === cur.length - 1
            ? { ...item, amountAed: String(totalAedNum - othersSum) }
            : item
        );
      }
      const even = buildEvenDrafts(totalAedNum, cur.length);
      return even.map((d, i) => ({
        ...d,
        label: cur[i]?.label || d.label,
        dueDate: cur[i]?.dueDate || "",
        status: cur[i]?.status ?? "PENDING",
      }));
    });
  }

  function handleTotalChange(raw: string) {
    setTotalInput(raw);
    const num = Math.max(0, Number(raw) || 0);
    setDrafts((prev) => {
      const next = buildEvenDrafts(num, splitCount);
      return next.map((d, i) => ({
        ...d,
        dueDate: prev[i]?.dueDate || "",
        status: prev[i]?.status ?? "PENDING",
        paymentMode: prev[i]?.paymentMode || "",
        reference: prev[i]?.reference || "",
      }));
    });
  }

  function handleSplitChange(nextSplit: number) {
    setSplitCount(nextSplit);
    const num = Math.max(0, Number(totalInput) || 0);
    setDrafts((prev) => {
      const next = buildEvenDrafts(num, nextSplit);
      return next.map((d, i) => ({
        ...d,
        dueDate: prev[i]?.dueDate || "",
        status: prev[i]?.status ?? "PENDING",
        paymentMode: prev[i]?.paymentMode || "",
        reference: prev[i]?.reference || "",
      }));
    });
  }

  function startRebuild() {
    const currentTotal = summary.totalAed || fallbackTotalAed;
    const currentSplit = Math.min(5, Math.max(1, installments.length || 2));
    setTotalInput(currentTotal > 0 ? String(currentTotal) : "");
    setSplitCount(currentSplit);
    setDrafts(
      installments.length > 0
        ? installments.slice(0, 5).map((inst) => ({
            label: inst.label,
            amountAed: inst.amountAed > 0 ? String(inst.amountAed) : "",
            dueDate: inst.dueDate || "",
            status: savedEdits[inst.id]?.status ?? inst.status,
            paymentMode: savedEdits[inst.id]?.paymentMode ?? inst.paymentMode ?? "",
            reference: savedEdits[inst.id]?.reference ?? inst.reference ?? "",
          }))
        : buildEvenDrafts(currentTotal, currentSplit)
    );
    setRebuilding(true);
  }

  async function handleSaveBuilderPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!hasValidTotal) {
      toast({ message: "Enter a total package amount greater than 0 AED first.", tone: "danger" });
      return;
    }
    if (diffFromTotal > 0) {
      toast({
        message: `Installment splits exceed the total package by ${formatAed(diffFromTotal)}.`,
        tone: "danger",
      });
      return;
    }
    if (diffFromTotal < 0) {
      toast({
        message: `Installment splits are short by ${formatAed(Math.abs(diffFromTotal))}.`,
        tone: "danger",
      });
      return;
    }
    setSavingPlan(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalAmountAed: totalAedNum,
          splitCount,
          installments: drafts.map((d, idx) => ({
            label: d.label.trim() || defaultLabel(idx, splitCount),
            amountAed: Math.max(0, Math.round(Number(d.amountAed) || 0)),
            dueDate: d.dueDate || null,
            status: d.status,
            paymentMode: d.paymentMode,
            reference: d.reference,
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({ message: err.error || "Could not save payment plan", tone: "danger" });
        return;
      }
      const data = await res.json();
      setRebuilding(false);
      onChanged(data.installments ?? [], data.totals);
      toast({
        message: `${splitCount}-split payment plan saved (${formatAed(totalAedNum)})`,
        tone: "success",
      });
    } catch {
      toast({ message: "Network error saving payment plan", tone: "danger" });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleSaveUpdates() {
    if (installments.length === 0) return;
    setSavingPlan(true);
    try {
      const totalAmt = installments.reduce((s, i) => s + i.amountAed, 0);
      const res = await fetch(`/api/leads/${leadId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalAmountAed: totalAmt,
          splitCount: installments.length,
          installments: installments.map((inst) => {
            const edit = savedEdits[inst.id];
            return {
              label: inst.label,
              amountAed: inst.amountAed,
              dueDate: edit?.dueDate || null,
              status: edit?.status ?? inst.status,
              paymentMode: edit?.paymentMode ?? inst.paymentMode ?? "",
              reference: edit?.reference ?? inst.reference ?? "",
            };
          }),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({ message: err.error || "Could not save payment updates", tone: "danger" });
        return;
      }
      const data = await res.json();
      onChanged(data.installments ?? [], data.totals);
      toast({ message: "Payment plan updated", tone: "success" });
    } catch {
      toast({ message: "Network error saving payment updates", tone: "danger" });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleClearPlan() {
    setSavingPlan(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/payments`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast({ message: "Could not clear payment plan", tone: "danger" });
        return;
      }
      const data = await res.json();
      setRebuilding(false);
      setTotalInput("");
      setSplitCount(2);
      setDrafts(buildEvenDrafts(0, 2));
      onChanged([], data.totals);
      toast({ message: "Payment plan cleared", tone: "default" });
    } finally {
      setSavingPlan(false);
    }
  }

  if (showBuilder) {
    return (
      <form onSubmit={handleSaveBuilderPlan} className="animate-fade-in space-y-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                {rebuilding ? "Rebuild payment plan" : "Create payment plan"}
              </h3>
              <p className="text-[12px] text-[var(--text-muted)]">
                Enter the total package amount, pick 1–5 splits, mark any paid installments, and save.
              </p>
            </div>
            {rebuilding && (
              <button
                type="button"
                onClick={() => setRebuilding(false)}
                className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Total Package Amount */}
          <div>
            <label
              htmlFor="plan-total-aed"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Total Package Amount (AED)
            </label>
            <input
              id="plan-total-aed"
              type="text"
              inputMode="numeric"
              required
              value={totalInput}
              onChange={(e) => handleTotalChange(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="e.g. 12000"
              className="tabular-nums w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] font-medium outline-none focus:border-[var(--brand-blue)]"
            />
          </div>

          {/* Split Selector (1 to 5 — locked until Total Package Amount is entered) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px]">
              <span className="font-medium text-[var(--text-secondary)]">
                Installment split (1 – 5)
              </span>
              {!hasValidTotal && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Enter total amount first
                </span>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => {
                const active = splitCount === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={!hasValidTotal}
                    onClick={() => handleSplitChange(n)}
                    className={`rounded-lg border px-2 py-2 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      active && hasValidTotal
                        ? "border-[var(--bg-obsidian)] bg-[var(--bg-obsidian)] text-white"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {n === 1 ? "1x Full" : `${n}-Split`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Editable Installment Breakdown */}
        {!hasValidTotal ? (
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-4 py-6 text-center text-[13px] text-[var(--text-muted)]">
            Enter the <strong>Total Package Amount (AED)</strong> above to unlock and customize the installment splits.
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-[var(--text-secondary)]">
                Installment schedule ({splitCount})
              </span>
              <div className="flex items-center gap-2">
                {sumMatchesTotal ? (
                  <span className="tabular-nums font-medium text-emerald-700">
                    Matches total ({formatAed(totalAedNum)})
                  </span>
                ) : diffFromTotal > 0 ? (
                  <span className="tabular-nums font-medium text-rose-600">
                    Exceeds total by {formatAed(diffFromTotal)}
                  </span>
                ) : (
                  <span className="tabular-nums font-medium text-amber-700">
                    {formatAed(Math.abs(diffFromTotal))} left to allocate
                  </span>
                )}
                {!sumMatchesTotal && (
                  <button
                    type="button"
                    onClick={handleAutoBalance}
                    className="rounded-md border border-[var(--brand-blue)]/30 bg-[var(--brand-blue-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-blue)] hover:bg-[var(--brand-blue)] hover:text-white"
                  >
                    Auto-balance
                  </button>
                )}
              </div>
            </div>

            {drafts.map((draft, idx) => {
              const isPaid = draft.status === "PAID";
              return (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                    isPaid
                      ? "border-emerald-200/90 bg-emerald-50/35"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        isPaid
                          ? "bg-emerald-600 text-white"
                          : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {isPaid ? <Check className="h-3 w-3" strokeWidth={2.5} /> : idx + 1}
                    </span>
                    <input
                      type="text"
                      value={draft.label}
                      onChange={(e) =>
                        setDrafts((cur) =>
                          cur.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={defaultLabel(idx, splitCount)}
                      aria-label={`Installment ${idx + 1} label`}
                      className="min-w-0 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px] font-medium outline-none focus:border-[var(--brand-blue)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDrafts((cur) =>
                          cur.map((item, i) =>
                            i === idx
                              ? { ...item, status: item.status === "PAID" ? "PENDING" : "PAID" }
                              : item
                          )
                        )
                      }
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
                        isPaid
                          ? "border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70"
                          : "border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                      {isPaid ? "Paid" : "Mark Paid"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                        Amount (AED)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft.amountAed}
                        placeholder="0"
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^\d]/g, "");
                          if (digits === "") {
                            setDrafts((cur) =>
                              cur.map((item, i) => (i === idx ? { ...item, amountAed: "" } : item))
                            );
                            return;
                          }
                          const clamped = Math.min(Number(digits), totalAedNum);
                          setDrafts((cur) =>
                            cur.map((item, i) =>
                              i === idx ? { ...item, amountAed: String(clamped) } : item
                            )
                          );
                        }}
                        className={`tabular-nums w-full rounded-lg border bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[13px] outline-none ${
                          diffFromTotal > 0
                            ? "border-rose-400 focus:border-rose-600"
                            : "border-[var(--border-strong)] focus:border-[var(--brand-blue)]"
                        }`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                        Due date (optional)
                      </label>
                      <DateTimePicker
                        mode="date"
                        size="sm"
                        value={draft.dueDate || null}
                        ariaLabel={`Due date for installment ${idx + 1}`}
                        placeholder="Pick due date"
                        onChange={(val) =>
                          setDrafts((cur) =>
                            cur.map((item, i) =>
                              i === idx ? { ...item, dueDate: val || "" } : item
                            )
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

        <div className="flex justify-end gap-2 pt-1">
          {rebuilding && (
            <button
              type="button"
              onClick={() => setRebuilding(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={savingPlan || !sumMatchesTotal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            <CreditCard className="h-3.5 w-3.5" strokeWidth={1.7} />
            {savingPlan ? "Saving..." : "Save payment"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="animate-fade-in space-y-4">
      {/* Progress Overview Card */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-band)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {installments.length === 1
                ? "Full payment plan"
                : `${installments.length}-split payment plan`}
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="tabular-nums text-[20px] font-semibold text-emerald-700">
                {formatAed(summary.paidAed)}
              </span>
              <span className="tabular-nums text-[13px] text-[var(--text-muted)]">
                collected of {formatAed(summary.totalAed)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={startRebuild}
              title="Change total or split count"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3 w-3" strokeWidth={1.7} />
              Edit splits
            </button>
            <button
              type="button"
              disabled={savingPlan}
              onClick={handleClearPlan}
              title="Clear payment plan"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1.5 text-[var(--text-muted)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${summary.pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)] tabular-nums">
            <span>
              {summary.paidCount} of {installments.length} installment
              {installments.length === 1 ? "" : "s"} paid ({summary.pct}%)
            </span>
            <span>Pending: {formatAed(summary.pendingAed)}</span>
          </div>
        </div>
      </div>

      {/* Installment List */}
      <div className="space-y-2.5">
        {installments.map((inst) => {
          const edit = savedEdits[inst.id] ?? {
            status: inst.status,
            dueDate: inst.dueDate || "",
            paymentMode: inst.paymentMode || "",
            reference: inst.reference || "",
          };
          const isPaid = edit.status === "PAID";
          const isOverdue =
            !isPaid && Boolean(edit.dueDate) && edit.dueDate < todayKey;

          return (
            <div
              key={inst.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                isPaid
                  ? "border-emerald-200/90 bg-emerald-50/35"
                  : isOverdue
                  ? "border-rose-200/90 bg-rose-50/30"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        isPaid
                          ? "bg-emerald-600 text-white"
                          : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {isPaid ? <Check className="h-3 w-3" strokeWidth={2.5} /> : inst.installmentNumber}
                    </span>
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      {inst.label}
                    </span>
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                        <AlertCircle className="h-3 w-3" strokeWidth={1.8} />
                        Overdue
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-muted)]">
                    <span className="tabular-nums text-[14px] font-semibold text-[var(--text-primary)]">
                      {formatAed(inst.amountAed)}
                    </span>
                    {inst.status === "PAID" && isPaid && inst.paidAt && (
                      <span className="text-emerald-700">
                        Paid{" "}
                        {new Date(inst.paidAt).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                        })}
                        {inst.markedByName ? ` · by ${inst.markedByName}` : ""}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSavedEdits((cur) => ({
                      ...cur,
                      [inst.id]: {
                        ...edit,
                        status: isPaid ? "PENDING" : "PAID",
                      },
                    }))
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    isPaid
                      ? "border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {isPaid ? "Paid" : "Mark Paid"}
                </button>
              </div>

              {/* Inline Due Date, Payment Mode & Reference */}
              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--border-hairline)]/70 pt-2.5 sm:grid-cols-3">
                <div>
                  <div className="mb-1 text-[11px] text-[var(--text-muted)]">Due date</div>
                  <DateTimePicker
                    mode="date"
                    size="sm"
                    value={edit.dueDate || null}
                    ariaLabel={`Due date for ${inst.label}`}
                    placeholder="Set date"
                    onChange={(val) =>
                      setSavedEdits((cur) => ({
                        ...cur,
                        [inst.id]: { ...edit, dueDate: val || "" },
                      }))
                    }
                  />
                </div>
                <div>
                  <div className="mb-1 text-[11px] text-[var(--text-muted)]">Payment mode</div>
                  <SelectDropdown
                    value={edit.paymentMode || ""}
                    ariaLabel={`Payment mode for ${inst.label}`}
                    size="xs"
                    fullWidth
                    onChange={(val) =>
                      setSavedEdits((cur) => ({
                        ...cur,
                        [inst.id]: { ...edit, paymentMode: val },
                      }))
                    }
                    options={[
                      { value: "", label: "Select mode..." },
                      ...PAYMENT_MODES.map((m) => ({ value: m, label: m })),
                    ]}
                  />
                </div>
                <div>
                  <div className="mb-1 text-[11px] text-[var(--text-muted)]">Ref / Receipt #</div>
                  <input
                    type="text"
                    value={edit.reference}
                    placeholder="Optional ref"
                    onChange={(e) =>
                      setSavedEdits((cur) => ({
                        ...cur,
                        [inst.id]: { ...edit, reference: e.target.value },
                      }))
                    }
                    className="h-[30px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] outline-none focus:border-[var(--brand-blue)]"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Explicit Save Payment Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
        <span className="text-[12px] text-[var(--text-muted)]">
          {hasSavedDirty
            ? "You have unsaved payment updates."
            : "All payment changes saved."}
        </span>
        <button
          type="button"
          disabled={savingPlan || !hasSavedDirty}
          onClick={handleSaveUpdates}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40"
        >
          <CreditCard className="h-3.5 w-3.5" strokeWidth={1.7} />
          {savingPlan ? "Saving..." : "Save payment"}
        </button>
      </div>
    </div>
  );
}
