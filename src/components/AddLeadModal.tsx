"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, AlertCircle, Sparkles, AlertTriangle } from "lucide-react";
import {
  inferCorridorFromCampaign,
  inferDefaultsFromPhone,
  inferLanguageFromCampaign,
  LANGUAGES,
  normalizePhoneDigits,
  SERVICE_LIST,
  SERVICES,
  SOURCE_LABELS,
  type LeadSource,
  type ServiceKey,
} from "@/lib/domain";
import { useAriaValidationSync, useDialogLightDismiss } from "@/lib/validation";
import { useToast } from "@/components/ToastProvider";
import { SelectDropdown } from "@/components/SelectDropdown";
import type { LeadSummaryDTO } from "@/types/crm";

interface AddLeadModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  onOpenExistingLead?: (leadId: number) => void;
  existingLeads?: LeadSummaryDTO[];
  defaultService?: ServiceKey;
}

export function AddLeadModal({
  open,
  onClose,
  onCreated,
  onOpenExistingLead,
  existingLeads = [],
  defaultService = "STUDY",
}: AddLeadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { toast } = useToast();

  useDialogLightDismiss(dialogRef, open, onClose);
  useAriaValidationSync(formRef, open);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState<ServiceKey>(defaultService);
  const [source, setSource] = useState<LeadSource>("WHATSAPP");
  const [corridor, setCorridor] = useState("UAE -> UK");
  const [language, setLanguage] = useState<string>(LANGUAGES[0]);
  const [campaignName, setCampaignName] = useState("Direct WhatsApp");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");
  const [touched, setTouched] = useState({
    fullName: false,
    phone: false,
    email: false,
  });
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Track manual overrides so auto-inference never fights user edits
  const [corridorTouched, setCorridorTouched] = useState(false);
  const [languageTouched, setLanguageTouched] = useState(false);
  const [autoHint, setAutoHint] = useState("");

  useEffect(() => {
    if (open) {
      setService(defaultService);
      setCorridorTouched(false);
      setLanguageTouched(false);
      setAutoHint("");
      setServerError("");
      setTouched({ fullName: false, phone: false, email: false });
      setSubmitAttempted(false);
    }
  }, [open, defaultService]);

  // Live field validation
  const nameError = useMemo(() => {
    const trimmed = fullName.trim();
    if (!trimmed) return "First / full name is required.";
    if (trimmed.length < 2) return "Name must be at least 2 characters.";
    return "";
  }, [fullName]);

  const phoneError = useMemo(() => {
    const trimmed = phone.trim();
    if (!trimmed) return "Phone / WhatsApp number is required.";
    if (/[a-zA-Z]/.test(trimmed)) return "Phone number cannot contain letters.";
    const compact = trimmed.replace(/[\s\-()]/g, "");
    if (!compact.startsWith("+")) {
      return "Start with a country code, e.g. +971504760038.";
    }
    if (!/^\+[1-9]\d{6,14}$/.test(compact)) {
      return "Enter a valid number with country code (7–15 digits, e.g. +971504760038).";
    }
    return "";
  }, [phone]);

  const emailError = useMemo(() => {
    const trimmed = email.trim();
    if (!trimmed) return "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return "Enter a valid email address (e.g. name@domain.com).";
    }
    return "";
  }, [email]);

  const showNameError = (touched.fullName || submitAttempted) && Boolean(nameError);
  const showPhoneError = (touched.phone || submitAttempted) && Boolean(phoneError);
  const showEmailError = (touched.email || submitAttempted) && Boolean(emailError);
  const isFormValid = !nameError && !phoneError && !emailError;

  // Phone-prefix & campaign auto-inference
  useEffect(() => {
    if (!open) return;

    const phoneGuess = inferDefaultsFromPhone(phone, service);
    if (phoneGuess) {
      if (!corridorTouched && phoneGuess.corridor) setCorridor(phoneGuess.corridor);
      if (!languageTouched && phoneGuess.language) setLanguage(phoneGuess.language);
      setAutoHint(`Auto-filled from ${phoneGuess.countryLabel}`);
      return;
    }

    if (campaignName && campaignName !== "Direct WhatsApp") {
      const inferredCorridor = inferCorridorFromCampaign(campaignName);
      const inferredLang = inferLanguageFromCampaign(campaignName);
      if (!corridorTouched && inferredCorridor) setCorridor(inferredCorridor);
      if (!languageTouched && inferredLang) setLanguage(inferredLang);
      setAutoHint("Auto-filled from campaign name");
      return;
    }

    setAutoHint("");
  }, [phone, campaignName, service, open, corridorTouched, languageTouched]);

  // Live duplicate lead detection by normalized phone digits
  const duplicateLead = useMemo(() => {
    const digits = normalizePhoneDigits(phone);
    if (digits.length < 7) return null;
    const tail = digits.slice(-9);
    return (
      existingLeads.find((l) => {
        const lPhone = normalizePhoneDigits(l.phone);
        const lWa = normalizePhoneDigits(l.whatsapp || "");
        return (
          (lPhone.length >= 7 && (lPhone === digits || lPhone.endsWith(tail))) ||
          (lWa.length >= 7 && (lWa === digits || lWa.endsWith(tail)))
        );
      }) ?? null
    );
  }, [phone, existingLeads]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError("");
    setSubmitAttempted(true);
    setTouched({ fullName: true, phone: true, email: true });
    if (!isFormValid) {
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          service,
          source,
          corridor,
          language,
          campaignName,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error || "Could not save lead.");
        return;
      }

      if (data.pendingApproval) {
        toast({
          message: `Submitted ${fullName.trim()} for admin verification`,
          description:
            "This lead will appear in your pipeline once approved by an Admin.",
          durationMs: 5500,
        });
      } else {
        toast({
          message: `Created ${fullName.trim()}`,
          description: `${SERVICES[service].shortLabel} · ${corridor}`,
          tone: "success",
        });
      }

      setFullName("");
      setPhone("");
      setEmail("");
      setNotes("");
      setCorridorTouched(false);
      setLanguageTouched(false);
      onCreated();
      onClose();
    } catch {
      setServerError("Network error while creating lead.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="add-lead-title"
      className="modal-dialog m-auto w-[min(540px,94vw)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
        <div>
          <h2 id="add-lead-title" className="text-[18px] font-semibold tracking-[-0.01em]">
            Add new lead
          </h2>
          {autoHint && (
            <div className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-[var(--status-ok)]">
              <Sparkles className="h-3 w-3" strokeWidth={1.75} />
              <span>{autoHint}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4 px-6 py-5">
        {serverError && (
          <div className="flex items-center gap-2 rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{serverError}</span>
          </div>
        )}

        {duplicateLead && (
          <div className="animate-card-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-warn)]/25 bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-warn)]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div>
                <div className="font-medium">
                  Possible duplicate: {duplicateLead.fullName}
                </div>
                <div className="text-[12px] opacity-85">
                  {SERVICES[duplicateLead.service].shortLabel} · {duplicateLead.stage} ·{" "}
                  {duplicateLead.phone}
                </div>
              </div>
            </div>
            {onOpenExistingLead && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenExistingLead(duplicateLead.id);
                }}
                className="rounded-lg bg-[var(--bg-obsidian)] px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90"
              >
                Open existing case
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-fullname" className="mb-1 block text-[13px] font-medium">
              Full name <span className="text-[var(--status-danger)]">*</span>
            </label>
            <input
              id="lead-fullname"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setTouched((prev) => ({ ...prev, fullName: true }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, fullName: true }))}
              aria-invalid={showNameError}
              aria-describedby={showNameError ? "lead-fullname-err" : undefined}
              placeholder="Amina Al Mansoori"
              className={`w-full rounded-lg border px-3 py-2 text-[14px] outline-none ${
                showNameError
                  ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] focus:border-[var(--status-danger)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)] focus:border-[var(--bg-obsidian)]"
              }`}
            />
            {showNameError && (
              <div
                id="lead-fullname-err"
                className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--status-danger)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span>{nameError}</span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="lead-phone" className="mb-1 block text-[13px] font-medium">
              WhatsApp / phone <span className="text-[var(--status-danger)]">*</span>
            </label>
            <span id="lead-phone-hint" className="mb-1 block text-[12px] text-[var(--text-muted)]">
              Include country code, e.g. +971504760038
            </span>
            <input
              id="lead-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setTouched((prev) => ({ ...prev, phone: true }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
              aria-invalid={showPhoneError}
              aria-describedby={
                showPhoneError ? "lead-phone-hint lead-phone-err" : "lead-phone-hint"
              }
              placeholder="+971501234567"
              className={`w-full rounded-lg border px-3 py-2 text-[14px] outline-none ${
                showPhoneError
                  ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] focus:border-[var(--status-danger)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)] focus:border-[var(--bg-obsidian)]"
              }`}
            />
            {showPhoneError && (
              <div
                id="lead-phone-err"
                className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--status-danger)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span>{phoneError}</span>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-service" className="mb-1 block text-[13px] font-medium">
              Mobility service
            </label>
            <SelectDropdown
              id="lead-service"
              value={service}
              onChange={(val) => setService(val as ServiceKey)}
              ariaLabel="Mobility service"
              size="lg"
              fullWidth
              options={SERVICE_LIST.map((s) => ({ value: s.key, label: s.label }))}
            />
          </div>

          <div>
            <label htmlFor="lead-language" className="mb-1 block text-[13px] font-medium">
              Preferred language
            </label>
            <SelectDropdown
              id="lead-language"
              value={language}
              onChange={(val) => {
                setLanguageTouched(true);
                setLanguage(val);
              }}
              ariaLabel="Preferred language"
              size="lg"
              fullWidth
              options={LANGUAGES.map((lang) => ({ value: lang, label: lang }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-corridor" className="mb-1 block text-[13px] font-medium">
              Corridor
            </label>
            <input
              id="lead-corridor"
              type="text"
              value={corridor}
              onChange={(e) => {
                setCorridorTouched(true);
                setCorridor(e.target.value);
              }}
              placeholder="LKA -> DXB"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
          </div>

          <div>
            <label htmlFor="lead-source" className="mb-1 block text-[13px] font-medium">
              Lead source
            </label>
            <SelectDropdown
              id="lead-source"
              value={source}
              onChange={(val) => setSource(val as LeadSource)}
              ariaLabel="Lead source"
              size="lg"
              fullWidth
              options={Object.entries(SOURCE_LABELS).map(([k, v]) => ({
                value: k,
                label: v,
              }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-email" className="mb-1 block text-[13px] font-medium">
              Email (optional)
            </label>
            <input
              id="lead-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setTouched((prev) => ({ ...prev, email: true }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
              aria-invalid={showEmailError}
              aria-describedby={showEmailError ? "lead-email-err" : undefined}
              placeholder="client@example.com"
              className={`w-full rounded-lg border px-3 py-2 text-[14px] outline-none ${
                showEmailError
                  ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] focus:border-[var(--status-danger)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)] focus:border-[var(--bg-obsidian)]"
              }`}
            />
            {showEmailError && (
              <div
                id="lead-email-err"
                className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--status-danger)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span>{emailError}</span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="lead-campaign" className="mb-1 block text-[13px] font-medium">
              Campaign name
            </label>
            <input
              id="lead-campaign"
              type="text"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="lead-notes" className="mb-1 block text-[13px] font-medium">
            Initial notes
          </label>
          <textarea
            id="lead-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Qualification details, target intake, or previous visa context"
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[var(--border-hairline)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-strong)] px-4 py-2 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !isFormValid}
            className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[14px] font-medium text-white transition-[opacity] duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? "Creating..." : "Create & auto-route"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
