import { requireAuth } from "@/lib/auth/session";
import { DashboardService } from "@/lib/services/recommendations.service";
import { getStats } from "@/lib/services/items.service";
import { getUserCollections } from "@/lib/services/collections.service";
import { DashboardClient } from "./DashboardClient";

export default async function DashboardPage() {
  const session = await requireAuth();

  const [{ continueItems, recentItems, quickWins, recommendations }, stats, collections] =
    await Promise.all([
      DashboardService.getDashboardData(session.id, {
        continue: 4,
        quickWins: 6,
        recommendations: 6,
        recent: 6,
      }),
      getStats(session.id),
      getUserCollections(session.id),
    ]);

  return (
    <DashboardClient
      initialContinueItems={continueItems}
      initialRecentItems={recentItems}
      initialQuickWins={quickWins}
      initialRecommendations={recommendations}
      stats={stats}
      collections={collections}
    />
  );
}
