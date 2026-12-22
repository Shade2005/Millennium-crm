"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { useAriaValidationSync } from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  useAriaValidationSync(formRef, true);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = new URLSearchParams(window.location.search).get("reason");
    if (reason === "office_ip") {
      setError(
        "Office network required. Please connect to the Millennium Advisory office Wi-Fi."
      );
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!formRef.current?.checkValidity()) {
      formRef.current?.reportValidity();
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      if (data?.advisor?.role === "ops") {
        router.push("/processing");
      } else {
        router.push("/");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-band)] px-4">
      <div className="w-full max-w-[400px] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-sm">
        <div className="flex h-[3px] w-full" aria-hidden="true">
          <span className="h-full w-[72%] bg-[var(--brand-blue)]" />
          <span className="h-full w-[28%] bg-[var(--brand-red)]" />
        </div>
        <div className="p-7">
        <div className="mb-6 flex justify-center">
          <img
            src="/millennium-logo.png"
            alt="Millennium Advisory"
            className="h-16 w-auto object-contain"
          />
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="mb-1 block text-[13px] font-medium">
              Work email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="name@millenniumadvisoryservices.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-error="login-email-err"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
            <div id="login-email-err" className="field-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Enter a valid work email address.</span>
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1 block text-[13px] font-medium">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-error="login-pass-err"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] outline-none focus:border-[var(--bg-obsidian)]"
            />
            <div id="login-pass-err" className="field-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Enter your password.</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[var(--brand-blue)] px-4 py-2.5 text-[14px] font-medium text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
}
