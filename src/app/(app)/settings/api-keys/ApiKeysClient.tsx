"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function keyStatus(key: ApiKeyView): { label: string; className: string; dot: string } {
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now()) {
    return { label: "Expired", className: "bg-surface-2 text-muted", dot: "bg-gray" };
  }
  return { label: "Active", className: "bg-success-soft text-ink", dot: "bg-success" };
}

export function ApiKeysClient({ initialKeys }: { initialKeys: ApiKeyView[] }) {
  const [keys, setKeys] = useState<ApiKeyView[]>(initialKeys);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [expires, setExpires] = useState<string>("90");
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    setNewToken(null);
    setCopied(false);

    try {
      const expiresInDays = expires === "never" ? null : Number(expires);
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), expiresInDays }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create API key");
      setNewToken(data.token);
      setName("");
      if (data.apiKey) {
        setKeys((current) => [data.apiKey as ApiKeyView, ...current]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically. Select the key and copy it manually.");
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/api-keys/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke API key");
      setKeys((current) => current.filter((key) => key.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke API key");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {newToken && (
        <div
          role="status"
          className="animate-dialog rounded-card border-2 border-[#111] bg-accent p-4 text-[#111] shadow-brutal"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <TriangleAlert className="h-4 w-4 shrink-0" strokeWidth={2.75} />
            <span>Copy this key now — it will not be shown again.</span>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all rounded-control border-2 border-[#111] bg-[#FFFEF8] px-3 py-2 font-mono text-xs font-bold text-[#111]">
              {newToken}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="press inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-control border-2 border-[#111] bg-[#111] px-4 text-xs font-extrabold text-[#FFFEF8] shadow-[3px_3px_0_0_#111]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              ) : (
                <Copy className="h-3.5 w-3.5" strokeWidth={2.75} />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-control border-2 border-danger bg-danger/10 px-3 py-2 text-xs font-bold text-danger"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="brutal-card space-y-3 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-extrabold tracking-tight text-ink">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border-2 border-[#111] bg-accent text-[#111]">
            <Plus className="h-4 w-4" strokeWidth={3} />
          </span>
          <span>Create a new key</span>
        </h2>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="api-key-name" className="sr-only">
            Key name
          </label>
          <input
            id="api-key-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            placeholder="Key name (e.g. Chrome extension)"
            className="field min-w-0 flex-1"
          />
          <label htmlFor="api-key-expiry" className="sr-only">
            Expiration
          </label>
          <select
            id="api-key-expiry"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
            className="field w-full cursor-pointer sm:w-auto"
          >
            <option value="30">Expires in 30 days</option>
            <option value="90">Expires in 90 days</option>
            <option value="365">Expires in 1 year</option>
            <option value="never">Never expires</option>
          </select>
          <button
            type="submit"
            disabled={creating || !name.trim()}
            className="btn-primary h-[42px] px-4 text-xs"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.75} />
            ) : (
              <KeyRound className="h-3.5 w-3.5" strokeWidth={2.75} />
            )}
            <span>Create key</span>
          </button>
        </div>
        <p className="text-[11px] font-semibold leading-relaxed text-muted">
          Keys are save-only: they can only add links to your inbox via{" "}
          <code className="rounded-[4px] border border-border bg-surface-2 px-1 py-0.5 font-mono text-[10px] font-bold text-ink">
            POST /api/v1/extension/save
          </code>{" "}
          with an{" "}
          <code className="rounded-[4px] border border-border bg-surface-2 px-1 py-0.5 font-mono text-[10px] font-bold text-ink">
            Authorization: Bearer &lt;key&gt;
          </code>{" "}
          header. The full key is shown once and stored only as a hash.
        </p>
      </form>

      <div className="brutal-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b-2 border-border px-4 py-3">
          <h2 className="text-sm font-extrabold tracking-tight text-ink">Your keys</h2>
          <span className="rounded-badge border-2 border-border bg-surface px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-muted">
            {keys.length} total
          </span>
        </div>

        {keys.length === 0 ? (
          <div className="p-6 text-center text-xs font-semibold text-muted">
            No API keys yet. Create one above to connect the browser extension.
          </div>
        ) : (
          <ul>
            {keys.map((key) => {
              const status = keyStatus(key);
              return (
                <li
                  key={key.id}
                  className="flex flex-wrap items-center gap-3 border-b-2 border-border/15 px-4 py-3.5 last:border-b-0"
                >
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-extrabold text-ink">{key.name}</span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-badge border-2 border-border px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                          status.className
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn("h-2 w-2 rounded-[2px] border border-[#111]", status.dot)}
                        />
                        {status.label}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] font-bold text-muted">
                      {key.prefix}••••••••
                    </div>
                    <div className="mt-1 text-[11px] font-semibold leading-relaxed text-muted">
                      Created {formatDate(key.createdAt)} · Last used {formatDate(key.lastUsedAt)} ·
                      Expires {formatDate(key.expiresAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevoke(key.id)}
                    disabled={revokingId === key.id}
                    aria-label={`Revoke ${key.name}`}
                    title="Revoke key"
                    className="icon-btn h-9 w-9 shrink-0 hover:border-danger hover:text-danger"
                  >
                    {revokingId === key.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.75} />
                    ) : (
                      <Trash2 className="h-4 w-4" strokeWidth={2.75} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
