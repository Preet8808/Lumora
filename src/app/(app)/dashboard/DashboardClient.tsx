"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ItemWithDetails } from "@/lib/services/items.service";
import type { CollectionWithCount } from "@/lib/services/collections.service";
import { SavedItemCard } from "@/components/items/SavedItemCard";
import { CollectionFolderCard } from "@/components/ui/CollectionFolderCard";
import { QuickSaveBar } from "@/components/ui/QuickSaveBar";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { ItemStatus } from "@/components/ui/StatusBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { cn, formatDuration, safeExternalUrl } from "@/lib/utils";
import {
  Bell,
  ChevronRight,
  Play,
  Clock,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Bookmark,
  Plus,
  type LucideIcon,
} from "lucide-react";

interface DashboardStats {
  inbox: number;
  continue: number;
  favorites: number;
  collections: number;
  tags: number;
  archive: number;
}

interface DashboardClientProps {
  initialContinueItems: ItemWithDetails[];
  initialRecentItems: ItemWithDetails[];
  initialQuickWins: ItemWithDetails[];
  initialRecommendations: ItemWithDetails[];
  stats: DashboardStats;
  collections: CollectionWithCount[];
}

type ItemOverride = Partial<Pick<ItemWithDetails, "status" | "isFavorite" | "progress">>;

function SectionHeader({
  id,
  title,
  subtitle,
  icon: Icon,
  tile,
  href,
  linkLabel,
}: {
  id: string;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  tile?: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-3.5 flex items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-tile border-2 border-[#111]",
              tile
            )}
          >
            <Icon className="h-4 w-4 text-[#111]" strokeWidth={2.75} />
          </span>
        )}
        <div className="min-w-0">
          <h2
            id={id}
            className="truncate text-base font-extrabold tracking-tight text-ink sm:text-lg"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="truncate text-[11px] font-semibold text-muted sm:text-xs">{subtitle}</p>
          )}
        </div>
      </div>
      {href && linkLabel && (
        <Link
          href={href}
          className="flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 text-xs font-extrabold text-ink underline decoration-2 underline-offset-4 transition-colors hover:bg-surface-2"
        >
          <span>{linkLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.75} />
        </Link>
      )}
    </div>
  );
}

export function DashboardClient({
  initialContinueItems,
  initialRecentItems,
  initialQuickWins,
  initialRecommendations,
  stats,
  collections,
}: DashboardClientProps) {
  // Local optimistic overrides layered over server props so `router.refresh()`
  // (e.g. after Quick Save) still updates the lists.
  const [overrides, setOverrides] = useState<Record<string, ItemOverride>>({});

  const applyOverrides = (list: ItemWithDetails[]) =>
    list.map((item) => (overrides[item.id] ? { ...item, ...overrides[item.id] } : item));

  const continueItems = applyOverrides(initialContinueItems);
  const recentItems = applyOverrides(initialRecentItems);
  const quickWins = applyOverrides(initialQuickWins);
  const recommendations = applyOverrides(initialRecommendations);

  const patchItem = async (itemId: string, updates: ItemOverride) => {
    setOverrides((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...updates } }));
    try {
      const res = await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        console.error(`Failed to update item ${itemId}: ${res.status}`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleStatusChange = (itemId: string, newStatus: ItemStatus) =>
    patchItem(itemId, { status: newStatus });

  const handleFavoriteToggle = (itemId: string, currentFav: boolean) =>
    patchItem(itemId, { isFavorite: !currentFav });

  const handleProgressChange = (itemId: string, newProgress: number) =>
    patchItem(itemId, { progress: newProgress });

  return (
    <div className="space-y-8 md:space-y-10">
      {/* Hero: headline, quick save, inbox banner */}
      <section aria-labelledby="dashboard-hero">
        <h1
          id="dashboard-hero"
          className="text-[32px] font-extrabold leading-[1.06] tracking-[-0.035em] text-ink sm:text-4xl lg:text-[42px]"
        >
          <span className="block">Save now.</span>
          <span className="block">Find anytime.</span>
        </h1>

        <div className="mt-5 grid gap-3 lg:grid-cols-2 lg:items-center">
          <QuickSaveBar />

          <Link
            href="/inbox"
            className="group flex min-h-[48px] items-center gap-3 rounded-card border-2 border-border bg-success-soft px-3 py-2.5 shadow-brutal-xs transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-brutal-sm sm:min-h-[52px] sm:px-3.5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile border-2 border-[#111] bg-success">
              <Bell className="h-[18px] w-[18px] text-[#111]" strokeWidth={2.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-extrabold tracking-tight text-ink">
                {stats.inbox > 0
                  ? `${stats.inbox} new ${stats.inbox === 1 ? "link" : "links"} waiting`
                  : "Inbox is all caught up"}
              </span>
              <span className="block text-xs font-semibold text-ink/70">
                {stats.inbox > 0 ? "Review now" : "Browse inbox"}
              </span>
            </span>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-ink transition-transform duration-150 group-hover:translate-x-0.5"
              strokeWidth={2.75}
            />
          </Link>
        </div>
      </section>

      {/* My Collections */}
      <section aria-labelledby="my-collections">
        <SectionHeader
          id="my-collections"
          title="My Collections"
          href="/collections"
          linkLabel="View all"
        />

        {collections.length === 0 ? (
          <Link
            href="/collections"
            className="flex items-center justify-center gap-2 rounded-card border-2 border-dashed border-border/50 bg-surface px-4 py-6 text-sm font-bold text-muted transition-colors hover:border-border hover:text-ink"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            <span>Create your first collection</span>
          </Link>
        ) : (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 sm:gap-x-4 md:grid-cols-3 xl:grid-cols-4">
            {collections.slice(0, 8).map((collection) => (
              <CollectionFolderCard key={collection.id} collection={collection} />
            ))}
          </div>
        )}
      </section>

      {/* Continue */}
      {continueItems.length > 0 && (
        <section aria-labelledby="continue-heading">
          <SectionHeader
            id="continue-heading"
            title="Continue"
            icon={Play}
            tile="bg-success"
            href="/continue"
            linkLabel="View all"
          />

          <div className="grid gap-4 md:grid-cols-2">
            {continueItems.map((item) => (
              <article key={item.id} className="brutal-card flex flex-col justify-between p-4">
                <div className="flex gap-3.5">
                  {item.thumbnailUrl ? (
                    <div className="relative h-[60px] w-24 shrink-0 overflow-hidden rounded-tile border-2 border-border bg-surface-2">
                      <RemoteImage
                        src={item.thumbnailUrl}
                        alt=""
                        fill
                        sizes="96px"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex h-[60px] w-24 shrink-0 items-center justify-center rounded-tile border-2 border-border bg-surface-2 text-[10px] font-extrabold uppercase tracking-wide text-muted">
                      {item.type}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-bold text-muted">
                      <span className="capitalize">{item.type}</span>
                      <span aria-hidden="true">•</span>
                      <span className="truncate">
                        {formatDuration(item.duration, item.durationIsEstimate) || item.domain}
                      </span>
                    </div>
                    <Link href={`/item/${item.id}`} className="block">
                      <h3 className="line-clamp-2 text-sm font-extrabold leading-snug tracking-tight text-ink underline-offset-2 hover:underline">
                        {item.title}
                      </h3>
                    </Link>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t-2 border-border/15 pt-3">
                  <div className="min-w-[140px] flex-1 sm:max-w-[220px]">
                    <ProgressBar
                      progress={item.progress}
                      onProgressChange={(p) => handleProgressChange(item.id, p)}
                      interactive={true}
                      size="sm"
                    />
                  </div>

                  <div className="ml-auto flex items-center gap-2">
                    <Link href={`/item/${item.id}`} className="btn-secondary h-9 px-3 text-xs">
                      Details
                    </Link>
                    <a
                      href={safeExternalUrl(item.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary h-9 px-3 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.75} />
                      <span>Continue</span>
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Recently Saved */}
      <section aria-labelledby="recent-heading">
        <SectionHeader
          id="recent-heading"
          title="Recently Saved"
          icon={Bookmark}
          tile="bg-blue"
          href="/inbox"
          linkLabel="Go to Inbox"
        />

        {recentItems.length === 0 ? (
          <div className="brutal-card p-8 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-tile border-2 border-border bg-accent text-[#111] shadow-brutal-xs">
              <Bookmark className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <p className="text-sm font-bold text-ink">No items saved yet.</p>
            <p className="mt-1 text-xs font-medium text-muted">
              Paste a link above or press <kbd>N</kbd> to save your first item.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {recentItems.slice(0, 6).map((item) => (
              <SavedItemCard
                key={item.id}
                item={item}
                onStatusChange={(s) => handleStatusChange(item.id, s)}
                onFavoriteToggle={() => handleFavoriteToggle(item.id, item.isFavorite)}
                onProgressChange={(p) => handleProgressChange(item.id, p)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Quick Wins (<= 15 min content) */}
      {quickWins.length > 0 && (
        <section aria-labelledby="quick-wins-heading">
          <SectionHeader
            id="quick-wins-heading"
            title="Quick Wins"
            subtitle="Short content under 15 minutes"
            icon={Clock}
            tile="bg-yellow"
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {quickWins.map((item) => (
              <SavedItemCard
                key={item.id}
                item={item}
                onStatusChange={(s) => handleStatusChange(item.id, s)}
                onFavoriteToggle={() => handleFavoriteToggle(item.id, item.isFavorite)}
                onProgressChange={(p) => handleProgressChange(item.id, p)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recommended (deterministic heuristics) */}
      {recommendations.length > 0 && (
        <section aria-labelledby="recommended-heading">
          <SectionHeader
            id="recommended-heading"
            title="Recommended For You"
            icon={Sparkles}
            tile="bg-pink"
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {recommendations.map((item) => (
              <SavedItemCard
                key={item.id}
                item={item}
                onStatusChange={(s) => handleStatusChange(item.id, s)}
                onFavoriteToggle={() => handleFavoriteToggle(item.id, item.isFavorite)}
                onProgressChange={(p) => handleProgressChange(item.id, p)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
