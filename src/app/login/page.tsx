"use client";

import React, { useRef, useState } from "react";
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
      router.push("/");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-band)] px-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-7 shadow-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--bg-obsidian)] text-[14px] font-semibold text-white">
            M
          </span>
          <div>
            <h1 className="text-[18px] font-semibold tracking-[-0.01em]">
              Millennium Advisory
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Sign in to your CRM workspace
            </p>
          </div>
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
            className="w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-[14px] font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
