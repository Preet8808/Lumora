import { requireAuth } from "@/lib/auth/session";
import { getItems } from "@/lib/services/items.service";
import { getUserTags } from "@/lib/services/tags.service";
import { InboxClient } from "../inbox/InboxClient";

export default async function FavoritesPage() {
  const session = await requireAuth();

  const [itemsPage, tags] = await Promise.all([
    getItems({ userId: session.id, isFavorite: true, sortBy: "savedAt", sortOrder: "desc" }),
    getUserTags(session.id),
  ]);

  return (
    <InboxClient
      initialItems={itemsPage.items}
      initialTotal={itemsPage.total}
      initialLimit={itemsPage.limit}
      initialOffset={itemsPage.offset}
      query={{ isFavorite: true }}
      availableTags={tags}
      header={{
        title: "Favorites",
        subtitle: "Your starred, high-priority saves",
        icon: "star",
        tile: "bg-yellow",
      }}
      emptyTitle="No favorites yet"
      emptyDescription="Click the star icon on any card to pin your favorite items here for fast access."
      emptyIcon="star"
    />
  );
}
