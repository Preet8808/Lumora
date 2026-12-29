import { requireAuth } from "@/lib/auth/session";
import { getItems } from "@/lib/services/items.service";
import { InboxClient } from "../inbox/InboxClient";
import { getUserTags } from "@/lib/services/tags.service";

export default async function ContinuePage() {
  const session = await requireAuth();

  const [itemsPage, tags] = await Promise.all([
    getItems({
      userId: session.id,
      inProgress: true,
      sortBy: "savedAt",
      sortOrder: "desc",
    }),
    getUserTags(session.id),
  ]);

  return (
    <InboxClient
      initialItems={itemsPage.items}
      initialTotal={itemsPage.total}
      initialLimit={itemsPage.limit}
      initialOffset={itemsPage.offset}
      query={{ inProgress: true }}
      availableTags={tags}
      header={{
        title: "Continue Consuming",
        subtitle: "Pick up right where you left off",
        icon: "play",
        tile: "bg-success",
      }}
      emptyTitle="No items in progress"
      emptyDescription="When you start reading or watching content, items with progress will appear here for instant resumption."
      emptyIcon="play"
    />
  );
}
