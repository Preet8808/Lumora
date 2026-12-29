import { requireAuth } from "@/lib/auth/session";
import { listApiKeys } from "@/lib/services/api-keys.service";
import { PageHeader } from "@/components/ui/PageHeader";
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
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="API keys"
        subtitle="Save links from the browser extension or scripts using the extension endpoint."
        icon="key"
        tile="bg-yellow"
        backHref="/dashboard"
        backLabel="Back to dashboard"
      />
      <ApiKeysClient initialKeys={initialKeys} />
    </div>
  );
}
