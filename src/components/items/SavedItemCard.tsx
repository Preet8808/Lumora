"use client";

import React from "react";
import Link from "next/link";
import { cn, formatTimeAgo, formatDuration, safeExternalUrl } from "@/lib/utils";
import { isNewItem, typeAccent } from "@/lib/design";
import { ItemWithDetails } from "@/lib/services/items.service";
import { StatusBadge, ItemStatus } from "@/components/ui/StatusBadge";
import { TagBadge } from "@/components/ui/TagBadge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { NewBadge } from "@/components/ui/NewBadge";
import {
  Star,
  ExternalLink,
  MessageSquare,
  BookOpen,
  Globe,
  Archive,
  Check,
} from "lucide-react";
import { YoutubeIcon, GithubIcon } from "@/components/ui/Icons";
import { RemoteImage } from "@/components/ui/RemoteImage";

interface SavedItemCardProps {
  item: ItemWithDetails;
  selected?: boolean;
  onSelect?: (selected: boolean) => void;
  onStatusChange?: (newStatus: ItemStatus) => void;
  onFavoriteToggle?: () => void;
  onProgressChange?: (newProgress: number) => void;
  onTagClick?: (tagId: string) => void;
  viewMode?: "grid" | "list";
}

/** Small palette-colored icon tile + black glyph shared by all card variants. */
function TypeTile({
  type,
  size = "md",
}: {
  type: string;
  size?: "sm" | "md" | "lg";
}) {
  const tile =
    size === "sm" ? "h-7 w-7 rounded-[8px]" : size === "lg" ? "h-12 w-12 rounded-tile" : "h-8 w-8 rounded-tile";
  const glyph = size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-5 w-5" : "h-4 w-4";

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center border-2 border-[#111] text-[#111]",
        size === "md" && "shadow-brutal-xs",
        tile
      )}
      style={{ backgroundColor: typeAccent(type) }}
      title={type}
    >
      {type === "youtube" ? (
        <YoutubeIcon className={cn(glyph, "text-[#111]")} />
      ) : type === "github" ? (
        <GithubIcon className={cn(glyph, "text-[#111]")} />
      ) : type === "reddit" ? (
        <MessageSquare className={cn(glyph, "text-[#111]")} strokeWidth={2.75} />
      ) : type === "article" ? (
        <BookOpen className={cn(glyph, "text-[#111]")} strokeWidth={2.75} />
      ) : (
        <Globe className={cn(glyph, "text-[#111]")} strokeWidth={2.75} />
      )}
    </span>
  );
}

const iconActionClass =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border-2 border-border bg-surface text-ink transition-colors hover:bg-surface-2";

export function SavedItemCard({
  item,
  selected = false,
  onSelect,
  onStatusChange,
  onFavoriteToggle,
  onProgressChange,
  onTagClick,
  viewMode = "grid",
}: SavedItemCardProps) {
  const formattedDuration = formatDuration(item.duration, item.durationIsEstimate);
  const isNew = isNewItem(item.savedAt);

  const favoriteButton = onFavoriteToggle ? (
    <button
      type="button"
      onClick={onFavoriteToggle}
      aria-label={item.isFavorite ? "Remove favorite" : "Mark as favorite"}
      aria-pressed={item.isFavorite}
      title={item.isFavorite ? "Remove favorite" : "Mark as favorite"}
      className={cn(
        iconActionClass,
        item.isFavorite && "border-border bg-accent text-[#111] hover:bg-accent"
      )}
    >
      <Star
        className="h-3.5 w-3.5"
        strokeWidth={2.5}
        fill={item.isFavorite ? "currentColor" : "none"}
      />
    </button>
  ) : null;

  if (viewMode === "list") {
    return (
      <div
        className={cn(
          "group relative flex flex-wrap items-center gap-3 rounded-card border-2 border-border bg-surface p-3 shadow-brutal-xs transition-colors sm:flex-nowrap sm:gap-4",
          selected && "selected-outline"
        )}
      >
        {/* Bulk select checkbox */}
        {onSelect && (
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onSelect(e.target.checked)}
            aria-label={`Select ${item.title}`}
            className="h-4 w-4 shrink-0 cursor-pointer rounded accent-[#FFCE2E]"
          />
        )}

        {/* Thumbnail or colored type tile */}
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-tile border-2 border-border bg-surface-2">
          {item.thumbnailUrl ? (
            <RemoteImage
              src={item.thumbnailUrl}
              alt=""
              fill
              sizes="56px"
              className="h-full w-full object-cover"
              fallback={<TypeTile type={item.type} size="md" />}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              <TypeTile type={item.type} size="md" />
            </span>
          )}
        </div>

        {/* Main Content */}
        <div className="min-w-0 flex-1 basis-[180px]">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-muted">
            <span className="flex min-w-0 items-center gap-1.5">
              {item.faviconUrl && (
                <RemoteImage
                  src={item.faviconUrl}
                  alt=""
                  width={14}
                  height={14}
                  sizes="14px"
                  className="h-3.5 w-3.5 shrink-0 rounded-[3px]"
                />
              )}
              <span className="truncate">{item.domain}</span>
            </span>
            <span aria-hidden="true">•</span>
            <span>{formatTimeAgo(item.savedAt)}</span>
            {formattedDuration && (
              <>
                <span aria-hidden="true">•</span>
                <span className="font-bold text-ink">{formattedDuration}</span>
              </>
            )}
            {isNew && <NewBadge />}
          </div>

          <Link href={`/item/${item.id}`} className="block">
            <h4 className="line-clamp-1 text-sm font-bold tracking-tight text-ink hover:underline">
              {item.title}
            </h4>
          </Link>

          {item.tags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {item.tags.slice(0, 3).map((tag) => (
                <TagBadge
                  key={tag.id}
                  name={tag.name}
                  color={tag.color}
                  onClick={() => onTagClick?.(tag.id)}
                />
              ))}
              {item.tags.length > 3 && (
                <span className="text-[10px] font-bold text-muted">+{item.tags.length - 3}</span>
              )}
            </div>
          )}
        </div>

        {/* Status, Progress & Actions */}
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          {item.progress > 0 && (
            <div className="hidden w-24 lg:block">
              <ProgressBar
                progress={item.progress}
                onProgressChange={onProgressChange}
                interactive={!!onProgressChange}
                size="sm"
              />
            </div>
          )}

          <StatusBadge status={item.status} onStatusChange={onStatusChange} menuAlign="right" />

          {favoriteButton}

          <a
            href={safeExternalUrl(item.url)}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original link"
            aria-label="Open original link"
            className={iconActionClass}
          >
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.5} />
          </a>
        </div>
      </div>
    );
  }

  // Default Grid View
  return (
    <article
      className={cn(
        "brutal-card group relative flex flex-col",
        selected && "selected-outline"
      )}
    >
      {/* Top Banner / Thumbnail */}
      <div className="relative aspect-video w-full overflow-hidden rounded-t-[14px] border-b-2 border-border bg-surface-2">
        {item.thumbnailUrl ? (
          <RemoteImage
            src={item.thumbnailUrl}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-surface-2">
                <TypeTile type={item.type} size="lg" />
              </div>
            }
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface-2">
            <TypeTile type={item.type} size="lg" />
          </div>
        )}

        {/* Top Badges Overlay */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            {onSelect && (
              <label className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] border-2 border-border bg-surface shadow-brutal-xs">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(e) => onSelect(e.target.checked)}
                  aria-label={`Select ${item.title}`}
                  className="h-4 w-4 cursor-pointer rounded accent-[#FFCE2E]"
                />
              </label>
            )}
            <TypeTile type={item.type} size="sm" />
            {isNew && <NewBadge />}
          </div>

          {formattedDuration && (
            <span className="pointer-events-auto shrink-0 rounded-badge border-2 border-border bg-surface px-2 py-1 text-[10px] font-extrabold leading-none text-ink shadow-brutal-xs">
              {formattedDuration}
            </span>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="flex flex-1 flex-col p-4">
        <div>
          {/* Domain & Saved Time */}
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted">
            {item.faviconUrl && (
              <RemoteImage
                src={item.faviconUrl}
                alt=""
                width={14}
                height={14}
                sizes="14px"
                className="h-3.5 w-3.5 shrink-0 rounded-[3px]"
              />
            )}
            <span className="truncate">{item.domain}</span>
            <span aria-hidden="true">•</span>
            <span className="shrink-0">{formatTimeAgo(item.savedAt)}</span>
          </div>

          {/* Title */}
          <Link href={`/item/${item.id}`} className="block">
            <h4 className="line-clamp-2 text-[15px] font-bold leading-snug tracking-tight text-ink decoration-2 underline-offset-2 group-hover:underline">
              {item.title}
            </h4>
          </Link>

          {/* Description */}
          {item.description && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
              {item.description}
            </p>
          )}

          {/* Tags */}
          {item.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {item.tags.map((tag) => (
                <TagBadge
                  key={tag.id}
                  name={tag.name}
                  color={tag.color}
                  onClick={() => onTagClick?.(tag.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Card Footer: Progress, Status & Actions */}
        <div className="mt-auto space-y-3 pt-4">
          {(item.progress > 0 || item.status === "IN_PROGRESS") && (
            <ProgressBar
              progress={item.progress}
              onProgressChange={onProgressChange}
              interactive={!!onProgressChange}
              size="sm"
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <StatusBadge status={item.status} onStatusChange={onStatusChange} />

            <div className="flex items-center gap-1.5">
              {item.status !== "FINISHED" && onStatusChange && (
                <button
                  type="button"
                  onClick={() => onStatusChange("FINISHED")}
                  title="Mark finished"
                  aria-label="Mark finished"
                  className={cn(iconActionClass, "hover:bg-accent")}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
              )}

              {item.status !== "ARCHIVED" && onStatusChange && (
                <button
                  type="button"
                  onClick={() => onStatusChange("ARCHIVED")}
                  title="Archive item"
                  aria-label="Archive item"
                  className={iconActionClass}
                >
                  <Archive className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              )}

              {favoriteButton}

              <a
                href={safeExternalUrl(item.url)}
                target="_blank"
                rel="noopener noreferrer"
                title="Open original link"
                aria-label="Open original link"
                className={iconActionClass}
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.5} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
