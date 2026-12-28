import type { DbClient } from "@/lib/db";
import { clampLimit } from "@/lib/pagination";
import {
  getAllItemsWithDetails,
  getItems,
  getStats,
  type ItemWithDetails,
} from "./items.service";

export interface RecommendationScore {
  item: ItemWithDetails;
  score: number;
  reason: string;
}

export interface DashboardLimits {
  continue?: number;
  quickWins?: number;
  recommendations?: number;
  recent?: number;
}

export interface DashboardData {
  continueItems: ItemWithDetails[];
  quickWins: ItemWithDetails[];
  recommendations: ItemWithDetails[];
  recentItems: ItemWithDetails[];
  stats: Awaited<ReturnType<typeof getStats>>;
}

const QUICK_WIN_MAX_MINUTES = 15;

export function isActiveItem(item: Pick<ItemWithDetails, "status">): boolean {
  return item.status !== "ARCHIVED" && item.status !== "FINISHED";
}

export function isInProgressItem(
  item: Pick<ItemWithDetails, "status" | "progress">
): boolean {
  return (
    isActiveItem(item) &&
    (item.status === "IN_PROGRESS" || (item.progress > 0 && item.progress < 100))
  );
}

export function selectContinueItems(
  items: ItemWithDetails[],
  limit: number = 6
): ItemWithDetails[] {
  return items.filter(isInProgressItem).slice(0, clampLimit(limit));
}

export function selectQuickWins(
  items: ItemWithDetails[],
  limit: number = 6
): ItemWithDetails[] {
  return items
    .filter(
      (item) =>
        isActiveItem(item) &&
        !item.durationIsEstimate &&
        item.duration !== null &&
        item.duration > 0 &&
        item.duration <= QUICK_WIN_MAX_MINUTES
    )
    .slice(0, clampLimit(limit));
}

/** Deterministic heuristic scoring; exported for unit tests. */
export function scoreRecommendationItems(
  allItems: ItemWithDetails[],
  limit: number = 6
): ItemWithDetails[] {
  const activeItems = allItems.filter(isActiveItem);
  if (!activeItems.length) return [];

  // Count tag frequency across the user's whole collection to infer interests.
  const tagFrequencies = new Map<string, number>();
  for (const item of allItems) {
    for (const tag of item.tags) {
      tagFrequencies.set(tag.id, (tagFrequencies.get(tag.id) || 0) + 1);
    }
  }

  const scoredList: RecommendationScore[] = [];
  const now = Date.now();

  for (const item of activeItems) {
    let score = 0;
    const reasons: string[] = [];

    // 1. Recency heuristic: saved in last 7 days gets higher attention.
    const daysSinceSaved = (now - new Date(item.savedAt).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceSaved <= 3) {
      score += 15;
      reasons.push("Recently saved");
    } else if (daysSinceSaved <= 7) {
      score += 8;
    }

    // 2. In-progress / unfinished items bonus.
    if (item.status === "IN_PROGRESS" || (item.progress > 0 && item.progress < 100)) {
      score += 20;
      reasons.push(`${item.progress}% in progress`);
    }

    // 3. Quick wins heuristic (known duration <= 15 minutes; estimates don't count).
    if (
      !item.durationIsEstimate &&
      item.duration &&
      item.duration > 0 &&
      item.duration <= QUICK_WIN_MAX_MINUTES
    ) {
      score += 12;
      reasons.push(`Quick read (${item.duration}m)`);
    }

    // 4. Tag affinity: matches the user's top interest tags.
    let tagBonus = 0;
    for (const tag of item.tags) {
      const freq = tagFrequencies.get(tag.id) || 0;
      if (freq >= 2) {
        tagBonus += freq * 2;
      }
    }
    if (tagBonus > 0) {
      score += Math.min(tagBonus, 25);
      reasons.push("Matches your core interests");
    }

    // 5. Favorites get a priority boost.
    if (item.isFavorite) {
      score += 10;
      reasons.push("Starred item");
    }

    scoredList.push({
      item,
      score,
      reason: reasons[0] || "Recommended for you",
    });
  }

  scoredList.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return new Date(b.item.savedAt).getTime() - new Date(a.item.savedAt).getTime();
  });

  return scoredList.slice(0, clampLimit(limit)).map((entry) => entry.item);
}

export class RecommendationService {
  /**
   * Computes recommended items for a user using deterministic heuristics.
   * Fetches the user's items once (with tags) and scores in memory.
   */
  static async getRecommendations(
    userId: string,
    limit: number = 6,
    client?: DbClient
  ): Promise<ItemWithDetails[]> {
    const allItems = await getAllItemsWithDetails(userId, client);
    return scoreRecommendationItems(allItems, limit);
  }

  /** Retrieves quick wins: active items with known duration <= 15 min (SQL-limited). */
  static async getQuickWins(
    userId: string,
    limit: number = 6,
    client?: DbClient
  ): Promise<ItemWithDetails[]> {
    const { items } = await getItems(
      {
        userId,
        excludeStatuses: ["ARCHIVED", "FINISHED"],
        maxDuration: QUICK_WIN_MAX_MINUTES,
        limit: clampLimit(limit),
        sortBy: "savedAt",
        sortOrder: "desc",
      },
      client
    );
    return items;
  }

  /** Retrieves items the user has started consuming (SQL-limited). */
  static async getContinueConsuming(
    userId: string,
    limit: number = 6,
    client?: DbClient
  ): Promise<ItemWithDetails[]> {
    const { items } = await getItems(
      {
        userId,
        inProgress: true,
        limit: clampLimit(limit),
        sortBy: "savedAt",
        sortOrder: "desc",
      },
      client
    );
    return items;
  }
}

export class DashboardService {
  /**
   * Fetches the user's library once (plus one stats aggregate query) and
   * derives Recent / Continue / Quick Wins / Recommendations in memory.
   */
  static async getDashboardData(
    userId: string,
    limits: DashboardLimits = {},
    client?: DbClient
  ): Promise<DashboardData> {
    const continueLimit = clampLimit(limits.continue, 4);
    const quickWinsLimit = clampLimit(limits.quickWins, 4);
    const recommendationsLimit = clampLimit(limits.recommendations, 4);
    const recentLimit = clampLimit(limits.recent, 6);

    const [allItems, stats] = await Promise.all([
      getAllItemsWithDetails(userId, client),
      getStats(userId, client),
    ]);

    return {
      continueItems: selectContinueItems(allItems, continueLimit),
      quickWins: selectQuickWins(allItems, quickWinsLimit),
      recommendations: scoreRecommendationItems(allItems, recommendationsLimit),
      recentItems: allItems.slice(0, recentLimit),
      stats,
    };
  }
}
