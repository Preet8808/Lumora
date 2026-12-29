"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  User,
  ShieldCheck,
  Check,
  type LucideIcon,
} from "lucide-react";

const FEATURE_BADGES: Array<{ icon: LucideIcon; label: string }> = [
  { icon: Check, label: "SSRF-safe fetches" },
  { icon: Check, label: "Isolated workspaces" },
  { icon: Check, label: "PostgreSQL storage" },
];

const DEMO_ACCOUNTS: Array<{
  email: string;
  name: string;
  note: string;
  icon: LucideIcon;
  tile: string;
}> = [
  {
    email: "demo@lumora.app",
    name: "Alex Chen",
    note: "Primary Demo (run npm run db:seed)",
    icon: Sparkles,
    tile: "bg-accent",
  },
  {
    email: "alice@lumora.app",
    name: "Alice Vance",
    note: "Data Isolation Test",
    icon: ShieldCheck,
    tile: "bg-blue",
  },
];

export default function LoginClient({ demoEnabled }: { demoEnabled: boolean }) {
  const router = useRouter();
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
    const payload = isRegister ? { name, email, password } : { email, password };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoUserEmail: string) => {
    if (!demoEnabled) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoUserEmail, password: "password123" }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Demo login failed");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log in as demo user");
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-10 text-ink">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="inline-flex flex-col items-center gap-2.5 rounded-card px-3 py-1"
            aria-label="Lumora home"
          >
            <span className="flex h-[52px] w-[52px] items-center justify-center rounded-card border-2 border-[#111] bg-accent text-2xl font-extrabold text-[#111] shadow-brutal">
              L
            </span>
            <span className="block text-2xl font-extrabold leading-none tracking-tight text-ink">
              Lumora
            </span>
            <span className="block text-xs font-semibold text-muted">
              Save it for Later — Your personal second-brain inbox
            </span>
          </Link>
        </div>

        {/* Card */}
        <div className="brutal-card p-5 sm:p-7">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">
            {isRegister ? "Create your workspace" : "Welcome back"}
          </h1>
          <p className="mb-5 mt-1 text-xs font-semibold text-muted">
            {isRegister
              ? "Sign up to start saving and organizing internet content"
              : "Sign in to access your saved knowledge base"}
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-control border-2 border-danger bg-danger/10 px-3 py-2 text-xs font-bold text-danger"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-extrabold text-ink">
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    strokeWidth={2.5}
                  />
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="Alex Chen"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="field pl-9"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-extrabold text-ink">
                Email address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={2.5}
                />
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field pl-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-extrabold text-ink">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={2.5}
                />
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  required
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field pl-9"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary h-11 w-full text-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.75} />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <span>{isRegister ? "Create Account" : "Sign In"}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={3} />
                </>
              )}
            </button>
          </form>

          {/* Toggle Register/Login */}
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => setIsRegister(!isRegister)}
              className="rounded-control px-2 py-1 text-xs font-extrabold text-ink underline decoration-2 underline-offset-4 transition-colors hover:bg-surface-2"
            >
              {isRegister
                ? "Already have an account? Sign in"
                : "Don't have an account? Sign up"}
            </button>
          </div>

          {/* 1-Click Instant Demo Workspaces (local development only) */}
          {demoEnabled && (
            <div className="mt-5 border-t-2 border-border pt-5">
              <p className="mb-2.5 text-center text-[11px] font-extrabold uppercase tracking-wider text-muted">
                Instant Demo Workspaces (dev only)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((demo) => {
                  const Icon = demo.icon;
                  return (
                    <button
                      key={demo.email}
                      type="button"
                      onClick={() => handleQuickDemo(demo.email)}
                      disabled={loading}
                      className="press rounded-control border-2 border-border bg-surface p-3 text-left shadow-brutal-xs transition-colors hover:bg-surface-2 disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 text-xs font-extrabold text-ink">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[#111] text-[#111] ${demo.tile}`}
                        >
                          <Icon className="h-3 w-3" strokeWidth={3} />
                        </span>
                        <span>{demo.name}</span>
                      </span>
                      <span className="mt-1 block text-[10px] font-semibold leading-snug text-muted">
                        {demo.note}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Feature badges */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {FEATURE_BADGES.map((badge) => {
            const Icon = badge.icon;
            return (
              <span
                key={badge.label}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-border bg-surface px-2.5 py-1 text-[11px] font-bold text-ink shadow-brutal-xs"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-[4px] border border-[#111] bg-success text-[#111]">
                  <Icon className="h-2.5 w-2.5" strokeWidth={3.5} />
                </span>
                {badge.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
