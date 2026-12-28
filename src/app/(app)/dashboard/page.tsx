import { requireAuth } from "@/lib/auth/session";
import { DashboardService } from "@/lib/services/recommendations.service";
import { DashboardClient } from "./DashboardClient";

export default async function DashboardPage() {
  const session = await requireAuth();

  const { continueItems, recentItems, quickWins, recommendations } =
    await DashboardService.getDashboardData(session.id, {
      continue: 4,
      quickWins: 6,
      recommendations: 6,
      recent: 6,
    });

  return (
    <DashboardClient
      initialContinueItems={continueItems}
      initialRecentItems={recentItems}
      initialQuickWins={quickWins}
      initialRecommendations={recommendations}
    />
  );
}
