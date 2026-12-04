"use client";

import React, { useRef, useState } from "react";
import { X, AlertCircle } from "lucide-react";
import { LANGUAGES, SERVICE_LIST, SOURCE_LABELS, type LeadSource, type ServiceKey } from "@/lib/domain";
import { useAriaValidationSync, useDialogLightDismiss } from "@/lib/validation";

interface AddLeadModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultService?: ServiceKey;
}

export function AddLeadModal({
  open,
  onClose,
  onCreated,
  defaultService = "STUDY",
}: AddLeadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useDialogLightDismiss(dialogRef, open, onClose);
  useAriaValidationSync(formRef, open);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState<ServiceKey>(defaultService);
  const [source, setSource] = useState<LeadSource>("WHATSAPP");
  const [corridor, setCorridor] = useState("UAE -> UK");
  const [language, setLanguage] = useState("English");
  const [campaignName, setCampaignName] = useState("Direct WhatsApp");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError("");
    if (!formRef.current?.checkValidity()) {
      formRef.current?.reportValidity();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email,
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

      setFullName("");
      setPhone("");
      setEmail("");
      setNotes("");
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
      className="m-auto w-[min(540px,94vw)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
        <h2 id="add-lead-title" className="text-[18px] font-semibold tracking-[-0.01em]">
          Add new lead
        </h2>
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-fullname" className="mb-1 block text-[13px] font-medium">
              Full name
            </label>
            <input
              id="lead-fullname"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              data-error="lead-fullname-err"
              placeholder="Amina Al Mansoori"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
            <div id="lead-fullname-err" className="field-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Enter the client full name.</span>
            </div>
          </div>

          <div>
            <label htmlFor="lead-phone" className="mb-1 block text-[13px] font-medium">
              WhatsApp / phone
            </label>
            <span id="lead-phone-hint" className="mb-1 block text-[12px] text-[var(--text-muted)]">
              Include country code, e.g. +971504760038
            </span>
            <input
              id="lead-phone"
              type="tel"
              required
              minLength={7}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-describedby="lead-phone-hint"
              data-error="lead-phone-err"
              placeholder="+971501234567"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
            <div id="lead-phone-err" className="field-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Enter a valid phone number with country code.</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-service" className="mb-1 block text-[13px] font-medium">
              Mobility service
            </label>
            <select
              id="lead-service"
              value={service}
              onChange={(e) => setService(e.target.value as ServiceKey)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            >
              {SERVICE_LIST.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lead-language" className="mb-1 block text-[13px] font-medium">
              Preferred language
            </label>
            <select
              id="lead-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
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
              onChange={(e) => setCorridor(e.target.value)}
              placeholder="LKA -> DXB"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
          </div>

          <div>
            <label htmlFor="lead-source" className="mb-1 block text-[13px] font-medium">
              Lead source
            </label>
            <select
              id="lead-source"
              value={source}
              onChange={(e) => setSource(e.target.value as LeadSource)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            >
              {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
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
              onChange={(e) => setEmail(e.target.value)}
              data-error="lead-email-err"
              placeholder="client@example.com"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
            <div id="lead-email-err" className="field-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Enter an email address in the format name@domain.com.</span>
            </div>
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
            disabled={submitting}
            className="rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-[14px] font-medium text-white transition-[opacity] duration-150 hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create & auto-route"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
