import { requireAuth } from "@/lib/auth/session";
import { getCollectionById } from "@/lib/services/collections.service";
import { getItems } from "@/lib/services/items.service";
import { getUserTags } from "@/lib/services/tags.service";
import { InboxClient } from "../../inbox/InboxClient";
import { collectionPageIcon } from "@/components/ui/PageHeader";
import { collectionAccent } from "@/lib/design";
import { notFound } from "next/navigation";

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuth();
  const { id } = await params;

  const collection = await getCollectionById(id, session.id);
  if (!collection) {
    notFound();
  }

  const [itemsPage, tags] = await Promise.all([
    getItems({ userId: session.id, collectionId: id, sortBy: "savedAt", sortOrder: "desc" }),
    getUserTags(session.id),
  ]);

  return (
    <InboxClient
      initialItems={itemsPage.items}
      initialTotal={itemsPage.total}
      initialLimit={itemsPage.limit}
      initialOffset={itemsPage.offset}
      query={{ collectionId: id }}
      availableTags={tags}
      header={{
        title: collection.name,
        subtitle: collection.description ?? undefined,
        icon: collectionPageIcon(collection.icon),
        accent: collectionAccent(collection),
        backHref: "/collections",
        backLabel: "All Collections",
      }}
    />
  );
}
