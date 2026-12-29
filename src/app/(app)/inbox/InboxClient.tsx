"use client";

import React, { useState } from "react";
import { ItemWithDetails } from "@/lib/services/items.service";
import { SavedItemCard } from "@/components/items/SavedItemCard";
import { BulkActionBar } from "@/components/items/BulkActionBar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, type PageIconName } from "@/components/ui/PageHeader";
import { ItemStatus } from "@/components/ui/StatusBadge";
import { tagColorForName } from "@/lib/design";
import {
  Inbox,
  LayoutGrid,
  List,
  CheckSquare,
  Square,
  Star,
  Play,
  Archive,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DEFAULT_ITEMS_LIMIT } from "@/lib/pagination";

type SortBy = "savedAt" | "title" | "progress";
type SortOrder = "asc" | "desc";

interface InboxQuery {
  status?: ItemStatus;
  isFavorite?: boolean;
  collectionId?: string;
  inProgress?: boolean;
}

interface InboxHeaderConfig {
  title: string;
  subtitle?: string;
  icon?: PageIconName;
  tile?: string;
  /** Hex accent override (collections). */
  accent?: string;
  backHref?: string;
  backLabel?: string;
}

interface InboxClientProps {
  initialItems: ItemWithDetails[];
  availableTags: Array<{ id: string; name: string }>;
  initialTotal?: number;
  initialLimit?: number;
  initialOffset?: number;
  query?: InboxQuery;
  /** Heading shown above the toolbar. Defaults to the Inbox heading. */
  header?: InboxHeaderConfig;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: "inbox" | "star" | "play" | "archive";
}

const DEFAULT_HEADER: InboxHeaderConfig = {
  title: "Inbox",
  subtitle: "Process, tag, and read your recently captured links",
  icon: "inbox",
  tile: "bg-blue",
};

const compactSelectClass =
  "h-9 cursor-pointer rounded-control border-2 border-border bg-surface px-2.5 text-xs font-bold text-ink shadow-brutal-xs";

export function InboxClient({
  initialItems,
  availableTags,
  initialTotal,
  initialLimit,
  initialOffset,
  query,
  header = DEFAULT_HEADER,
  emptyTitle,
  emptyDescription,
  emptyIcon = "inbox",
}: InboxClientProps) {
  const [items, setItems] = useState<ItemWithDetails[]>(initialItems);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>("savedAt");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [total, setTotal] = useState(initialTotal ?? initialItems.length);
  const [limit] = useState(initialLimit ?? DEFAULT_ITEMS_LIMIT);
  const [offset, setOffset] = useState(initialOffset ?? 0);
  const [isLoading, setIsLoading] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  const fetchPage = async (opts: {
    offset: number;
    type: string | null;
    sortBy: SortBy;
    sortOrder: SortOrder;
  }) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (query?.status) params.set("status", query.status);
      if (query?.isFavorite !== undefined) params.set("favorite", String(query.isFavorite));
      if (query?.collectionId) params.set("collectionId", query.collectionId);
      if (query?.inProgress) params.set("inProgress", "true");
      if (opts.type) params.set("type", opts.type);
      params.set("sortBy", opts.sortBy);
      params.set("sortOrder", opts.sortOrder);
      params.set("limit", String(limit));
      params.set("offset", String(Math.max(0, opts.offset)));

      const res = await fetch(`/api/items?${params.toString()}`);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = (await res.json()) as {
        items: ItemWithDetails[];
        total: number;
        limit: number;
        offset: number;
      };
      setItems(data.items ?? []);
      setTotal(typeof data.total === "number" ? data.total : 0);
      setOffset(typeof data.offset === "number" ? data.offset : opts.offset);
      setSelectedIds([]);
    } catch (e) {
      console.error("Failed to load items page:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTypeFilterChange = (value: string | null) => {
    setTypeFilter(value);
    void fetchPage({ offset: 0, type: value, sortBy, sortOrder });
  };

  const handleSortChange = (value: string) => {
    const [nextSortBy, nextSortOrder] = value.split("-") as [SortBy, SortOrder];
    setSortBy(nextSortBy);
    setSortOrder(nextSortOrder);
    void fetchPage({ offset: 0, type: typeFilter, sortBy: nextSortBy, sortOrder: nextSortOrder });
  };

  const handlePageChange = (page: number) => {
    const target = Math.min(Math.max(1, page), totalPages);
    void fetchPage({
      offset: (target - 1) * limit,
      type: typeFilter,
      sortBy,
      sortOrder,
    });
  };

  // Selection logic
  const isAllSelected = items.length > 0 && selectedIds.length === items.length;

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  };

  const handleSelectItem = (id: string, selected: boolean) => {
    if (selected) {
      setSelectedIds((prev) => [...prev, id]);
    } else {
      setSelectedIds((prev) => prev.filter((i) => i !== id));
    }
  };

  // Status & Card updates
  const updateItemInState = (itemId: string, updates: Partial<ItemWithDetails>) => {
    setItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, ...updates } : i))
    );
  };

  const handleStatusChange = async (itemId: string, newStatus: ItemStatus) => {
    // Finishing an item also completes its progress (server enforces the same rule).
    updateItemInState(
      itemId,
      newStatus === "FINISHED" ? { status: newStatus, progress: 100 } : { status: newStatus }
    );
    try {
      await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleFavoriteToggle = async (itemId: string, currentFav: boolean) => {
    updateItemInState(itemId, { isFavorite: !currentFav });
    try {
      await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: !currentFav }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleProgressChange = async (itemId: string, newProgress: number) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== itemId) return i;
        if (newProgress === 100) return { ...i, progress: newProgress, status: "FINISHED" };
        if (i.status === "FINISHED") {
          return {
            ...i,
            progress: newProgress,
            status: newProgress > 0 ? "IN_PROGRESS" : "WANT_TO_READ",
          };
        }
        return { ...i, progress: newProgress };
      })
    );
    try {
      await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress: newProgress }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  // Bulk operations
  const handleBulkArchive = async () => {
    try {
      await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archive", itemIds: selectedIds }),
      });
      setItems((prev) => prev.filter((i) => !selectedIds.includes(i.id)));
      setSelectedIds([]);
    } catch (e) {
      console.error(e);
    }
  };

  const handleBulkStatus = async (status: ItemStatus) => {
    try {
      await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status", itemIds: selectedIds, status }),
      });
      setItems((prev) =>
        prev.map((i) =>
          selectedIds.includes(i.id)
            ? status === "FINISHED"
              ? { ...i, status, progress: 100 }
              : { ...i, status }
            : i
        )
      );
      setSelectedIds([]);
    } catch (e) {
      console.error(e);
    }
  };

  const handleBulkDelete = async () => {
    try {
      await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", itemIds: selectedIds }),
      });
      setItems((prev) => prev.filter((i) => !selectedIds.includes(i.id)));
      setSelectedIds([]);
    } catch (e) {
      console.error(e);
    }
  };

  const handleBulkAddTag = async (tagId: string) => {
    try {
      await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addTag", itemIds: selectedIds, tagId }),
      });
      const tagObj = availableTags.find((t) => t.id === tagId);
      if (tagObj) {
        setItems((prev) =>
          prev.map((i) =>
            selectedIds.includes(i.id) && !i.tags.some((t) => t.id === tagId)
              ? { ...i, tags: [...i.tags, { ...tagObj, color: tagColorForName(tagObj.name) }] }
              : i
          )
        );
      }
      setSelectedIds([]);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div aria-busy={isLoading}>
      <PageHeader
        title={header.title}
        subtitle={header.subtitle}
        icon={header.icon}
        tile={header.tile}
        accent={header.accent}
        count={total}
        loading={isLoading}
        backHref={header.backHref}
        backLabel={header.backLabel}
      >
        {/* Filter / view toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              aria-pressed={isAllSelected}
              className={cn(
                "btn-secondary h-9 px-3 text-xs",
                isAllSelected && "bg-accent text-[#111] hover:bg-accent"
              )}
            >
              {isAllSelected ? (
                <CheckSquare className="h-3.5 w-3.5" strokeWidth={3} />
              ) : (
                <Square className="h-3.5 w-3.5" strokeWidth={2.75} />
              )}
              <span>Select all</span>
            </button>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Type Filter Dropdown */}
            <select
              value={typeFilter || ""}
              onChange={(e) => handleTypeFilterChange(e.target.value || null)}
              aria-label="Filter items by content type"
              className={compactSelectClass}
            >
              <option value="">All Types</option>
              <option value="youtube">YouTube</option>
              <option value="github">GitHub</option>
              <option value="reddit">Reddit</option>
              <option value="article">Articles</option>
              <option value="website">Websites</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => handleSortChange(e.target.value)}
              aria-label="Sort items by order"
              className={compactSelectClass}
            >
              <option value="savedAt-desc">Newest First</option>
              <option value="savedAt-asc">Oldest First</option>
              <option value="title-asc">Title (A-Z)</option>
              <option value="progress-desc">Highest Progress</option>
            </select>

            {/* View Mode Switcher */}
            <div className="flex items-center gap-1 rounded-control border-2 border-border bg-surface p-1 shadow-brutal-xs">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                title="Grid View"
                className={cn(
                  "flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-colors",
                  viewMode === "grid"
                    ? "bg-accent text-[#111]"
                    : "text-muted hover:bg-surface-2 hover:text-ink"
                )}
              >
                <LayoutGrid className="h-4 w-4" strokeWidth={2.75} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                aria-pressed={viewMode === "list"}
                title="List View"
                className={cn(
                  "flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-colors",
                  viewMode === "list"
                    ? "bg-accent text-[#111]"
                    : "text-muted hover:bg-surface-2 hover:text-ink"
                )}
              >
                <List className="h-4 w-4" strokeWidth={2.75} />
              </button>
            </div>
          </div>
        </div>
      </PageHeader>

      {/* Items List / Grid */}
      <div className="mt-6">
        {items.length === 0 && !isLoading ? (
          <EmptyState
            icon={
              emptyIcon === "star"
                ? Star
                : emptyIcon === "play"
                ? Play
                : emptyIcon === "archive"
                ? Archive
                : Inbox
            }
            title={emptyTitle || "Inbox Zero"}
            description={
              emptyDescription ||
              "You've processed all your saved items! Paste a new link with the 'N' key or discover items from your archives."
            }
          />
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <SavedItemCard
                key={item.id}
                item={item}
                selected={selectedIds.includes(item.id)}
                onSelect={(sel) => handleSelectItem(item.id, sel)}
                onStatusChange={(s) => handleStatusChange(item.id, s)}
                onFavoriteToggle={() => handleFavoriteToggle(item.id, item.isFavorite)}
                onProgressChange={(p) => handleProgressChange(item.id, p)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <SavedItemCard
                key={item.id}
                item={item}
                selected={selectedIds.includes(item.id)}
                onSelect={(sel) => handleSelectItem(item.id, sel)}
                onStatusChange={(s) => handleStatusChange(item.id, s)}
                onFavoriteToggle={() => handleFavoriteToggle(item.id, item.isFavorite)}
                onProgressChange={(p) => handleProgressChange(item.id, p)}
                viewMode="list"
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {total > 0 && (
        <div className="mt-6 flex flex-col gap-3 border-t-2 border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-bold text-muted">
            Showing {items.length > 0 ? offset + 1 : 0}–{offset + items.length} of {total}
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage <= 1 || isLoading}
                className="btn-secondary h-9 px-3 text-xs"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={3} />
                <span>Previous</span>
              </button>
              <span className="px-1 text-xs font-extrabold text-ink">
                Page {Math.min(currentPage, totalPages)} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage >= totalPages || isLoading}
                className="btn-secondary h-9 px-3 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" strokeWidth={3} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      <BulkActionBar
        selectedCount={selectedIds.length}
        onClearSelection={() => setSelectedIds([])}
        onBulkArchive={handleBulkArchive}
        onBulkStatus={handleBulkStatus}
        onBulkDelete={handleBulkDelete}
        onBulkAddTag={handleBulkAddTag}
        availableTags={availableTags}
      />
    </div>
  );
}
