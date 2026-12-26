"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";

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

function keyStatus(key: ApiKeyView): { label: string; className: string } {
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now()) {
    return { label: "Expired", className: "text-zinc-400 border-zinc-700 bg-zinc-800/60" };
  }
  return { label: "Active", className: "text-emerald-300 border-emerald-500/30 bg-emerald-500/10" };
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
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <TriangleAlert className="w-4 h-4" />
            Copy this key now — it will not be shown again.
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 break-all rounded-xl border border-zinc-700 bg-zinc-950/80 px-3 py-2 text-xs font-mono text-zinc-100">
              {newToken}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Plus className="w-4 h-4 text-indigo-400" />
          Create a new key
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            placeholder="Key name (e.g. Chrome extension)"
            className="flex-1 px-3 py-2 rounded-xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <select
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="30">Expires in 30 days</option>
            <option value="90">Expires in 90 days</option>
            <option value="365">Expires in 1 year</option>
            <option value="never">Never expires</option>
          </select>
          <button
            type="submit"
            disabled={creating || !name.trim()}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>Create key</span>
          </button>
        </div>
        <p className="text-[11px] text-zinc-500">
          Keys are save-only: they can only add links to your inbox via{" "}
          <code className="text-zinc-400">POST /api/v1/extension/save</code> with an{" "}
          <code className="text-zinc-400">Authorization: Bearer &lt;key&gt;</code> header.
          The full key is shown once and stored only as a hash.
        </p>
      </form>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">Your keys</h2>
          <span className="text-[11px] text-zinc-500">{keys.length} total</span>
        </div>

        {keys.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            No API keys yet. Create one above to connect the browser extension.
          </div>
        ) : (
          <ul className="divide-y divide-zinc-800/70">
            {keys.map((key) => {
              const status = keyStatus(key);
              return (
                <li key={key.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-zinc-100 truncate">{key.name}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-md border ${status.className}`}>
                        {status.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500 font-mono truncate">
                      {key.prefix}••••••••
                    </div>
                    <div className="mt-1 text-[10px] text-zinc-500">
                      Created {formatDate(key.createdAt)} · Last used {formatDate(key.lastUsedAt)} · Expires{" "}
                      {formatDate(key.expiresAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevoke(key.id)}
                    disabled={revokingId === key.id}
                    className="shrink-0 p-2 rounded-lg text-zinc-400 hover:text-red-300 hover:bg-red-500/10 transition-colors disabled:opacity-50 cursor-pointer"
                    title="Revoke key"
                  >
                    {revokingId === key.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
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
