"use client";

import React, { useState } from "react";
import { Archive, Check, Trash2, Tag as TagIcon, X } from "lucide-react";
import { ItemStatus } from "@/components/ui/StatusBadge";
import { tagAccent } from "@/lib/design";
import { cn } from "@/lib/utils";

interface BulkActionBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  onBulkArchive: () => void;
  onBulkStatus: (status: ItemStatus) => void;
  onBulkDelete: () => void;
  onBulkAddTag?: (tagId: string) => void;
  availableTags?: Array<{ id: string; name: string }>;
}

const actionButtonClass =
  "press flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border-2 border-border bg-surface px-2.5 text-xs font-extrabold text-ink shadow-brutal-xs transition-colors hover:bg-surface-2";

export function BulkActionBar(props: BulkActionBarProps) {
  if (props.selectedCount === 0) return null;
  return <BulkActionBarContent {...props} />;
}

function BulkActionBarContent({
  selectedCount,
  onClearSelection,
  onBulkArchive,
  onBulkStatus,
  onBulkDelete,
  onBulkAddTag,
  availableTags = [],
}: BulkActionBarProps) {
  const [showTagMenu, setShowTagMenu] = useState(false);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-3 md:bottom-6">
      {showTagMenu && onBulkAddTag && (
        <>
          <div
            className="pointer-events-auto fixed inset-0 z-40"
            onClick={() => setShowTagMenu(false)}
            aria-hidden="true"
          />
          <div
            id="bulk-tag-menu"
            role="menu"
            aria-label="Add tag to selected items"
            className="pointer-events-auto relative z-50 max-h-56 w-full max-w-xs overflow-y-auto rounded-card border-2 border-border bg-surface p-1.5 shadow-brutal-lg"
          >
            {availableTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onBulkAddTag(tag.id);
                  setShowTagMenu(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-extrabold text-ink transition-colors hover:bg-surface-2"
              >
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-[#111]"
                  style={{ backgroundColor: tagAccent(tag) }}
                />
                <span className="truncate">#{tag.name}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="pointer-events-auto relative z-50 flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-card border-2 border-border bg-surface px-2.5 py-2 text-ink shadow-brutal-lg sm:gap-2 sm:px-3"
      >
        <span className="inline-flex h-9 shrink-0 items-center rounded-badge border-2 border-[#111] bg-accent px-2.5 text-xs font-extrabold text-[#111]">
          {selectedCount} selected
        </span>

        {/* Mark Finished */}
        <button
          type="button"
          onClick={() => onBulkStatus("FINISHED")}
          className={cn(actionButtonClass, "hover:bg-accent")}
          title="Mark finished"
          aria-label="Mark finished"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
          <span className="hidden sm:inline">Mark Finished</span>
        </button>

        {/* Archive */}
        <button
          type="button"
          onClick={onBulkArchive}
          className={actionButtonClass}
          title="Archive selected"
          aria-label="Archive selected"
        >
          <Archive className="h-3.5 w-3.5" strokeWidth={2.75} />
          <span className="hidden sm:inline">Archive</span>
        </button>

        {/* Add Tag Dropdown */}
        {onBulkAddTag && availableTags.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTagMenu((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={showTagMenu}
            aria-controls="bulk-tag-menu"
            className={cn(actionButtonClass, showTagMenu && "bg-accent text-[#111] hover:bg-accent")}
            title="Add tag"
            aria-label="Add tag"
          >
            <TagIcon className="h-3.5 w-3.5" strokeWidth={2.75} />
            <span className="hidden sm:inline">Add Tag</span>
          </button>
        )}

        {/* Delete */}
        <button
          type="button"
          onClick={onBulkDelete}
          className={cn(actionButtonClass, "hover:border-danger hover:text-danger")}
          title="Delete selected"
          aria-label="Delete selected"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={2.75} />
          <span className="hidden sm:inline">Delete</span>
        </button>

        {/* Clear selection */}
        <button
          type="button"
          onClick={onClearSelection}
          className="icon-btn h-9 w-9 rounded-[10px]"
          title="Clear selection"
          aria-label="Clear selection"
        >
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}
