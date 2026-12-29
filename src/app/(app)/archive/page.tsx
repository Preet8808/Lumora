import { requireAuth } from "@/lib/auth/session";
import { getItems } from "@/lib/services/items.service";
import { getUserTags } from "@/lib/services/tags.service";
import { InboxClient } from "../inbox/InboxClient";

export default async function ArchivePage() {
  const session = await requireAuth();

  const [itemsPage, tags] = await Promise.all([
    getItems({ userId: session.id, status: "ARCHIVED", sortBy: "savedAt", sortOrder: "desc" }),
    getUserTags(session.id),
  ]);

  return (
    <InboxClient
      initialItems={itemsPage.items}
      initialTotal={itemsPage.total}
      initialLimit={itemsPage.limit}
      initialOffset={itemsPage.offset}
      query={{ status: "ARCHIVED" }}
      availableTags={tags}
      header={{
        title: "Archive",
        subtitle: "Items you've completed or moved out of the inbox",
        icon: "archive",
        tile: "bg-gray",
      }}
      emptyTitle="Archive is empty"
      emptyDescription="Archived items are kept safe here without cluttering your inbox or continue sections."
      emptyIcon="archive"
    />
  );
}
