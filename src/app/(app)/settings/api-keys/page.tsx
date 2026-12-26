import Link from "next/link";
import { ArrowLeft, KeyRound } from "lucide-react";
import { requireAuth } from "@/lib/auth/session";
import { listApiKeys } from "@/lib/services/api-keys.service";
import { ApiKeysClient, type ApiKeyView } from "./ApiKeysClient";

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default async function ApiKeysPage() {
  const session = await requireAuth();
  const keys = await listApiKeys(session.id);

  const initialKeys: ApiKeyView[] = keys.map((key) => ({
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    createdAt: toIso(key.createdAt) ?? new Date(0).toISOString(),
    lastUsedAt: toIso(key.lastUsedAt),
    expiresAt: toIso(key.expiresAt),
  }));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to dashboard
        </Link>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">API keys</h1>
            <p className="text-xs text-zinc-500">
              Save links from the browser extension or scripts using the extension endpoint.
            </p>
          </div>
        </div>
      </div>

      <ApiKeysClient initialKeys={initialKeys} />
    </div>
  );
}
