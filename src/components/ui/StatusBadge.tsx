"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, Inbox, Play, Archive, BookOpen } from "lucide-react";

export type ItemStatus = "INBOX" | "WANT_TO_READ" | "IN_PROGRESS" | "FINISHED" | "ARCHIVED";

interface StatusBadgeProps {
  status: ItemStatus | string;
  onStatusChange?: (newStatus: ItemStatus) => void;
  interactive?: boolean;
  className?: string;
  /** Which edge the dropdown aligns to. Use "right" when the chip sits at a card's right edge. */
  menuAlign?: "left" | "right";
}

const statusConfig: Record<
  ItemStatus,
  { label: string; icon: React.ElementType; tile: string }
> = {
  INBOX: { label: "Inbox", icon: Inbox, tile: "bg-blue" },
  WANT_TO_READ: { label: "To Read", icon: BookOpen, tile: "bg-yellow" },
  IN_PROGRESS: { label: "In Progress", icon: Play, tile: "bg-success" },
  FINISHED: { label: "Finished", icon: Check, tile: "bg-pink" },
  ARCHIVED: { label: "Archived", icon: Archive, tile: "bg-gray" },
};

const chipClass =
  "inline-flex items-center gap-1.5 rounded-badge border-2 border-border bg-surface py-0.5 pl-0.5 pr-2 text-[11px] font-extrabold uppercase tracking-wide text-ink transition-colors";

function StatusTile({
  icon: Icon,
  tile,
  className,
}: {
  icon: React.ElementType;
  tile: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border border-[#111]",
        tile,
        className
      )}
    >
      <Icon className="h-2.5 w-2.5 text-[#111]" strokeWidth={3} />
    </span>
  );
}

export function StatusBadge({
  status,
  onStatusChange,
  interactive = true,
  className,
  menuAlign = "left",
}: StatusBadgeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const currentKey = (status as ItemStatus) in statusConfig ? (status as ItemStatus) : "INBOX";
  const current = statusConfig[currentKey];

  if (!interactive || !onStatusChange) {
    return (
      <span className={cn(chipClass, className)}>
        <StatusTile icon={current.icon} tile={current.tile} />
        {current.label}
      </span>
    );
  }

  return (
    <div className="relative inline-block text-left" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className={cn(chipClass, "cursor-pointer hover:bg-surface-2 active:translate-y-px", className)}
        title="Change status"
      >
        <StatusTile icon={current.icon} tile={current.tile} />
        <span>{current.label}</span>
        <ChevronDown className="ml-0.5 h-3 w-3 opacity-70" strokeWidth={3} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div
            role="menu"
            className={cn(
              "absolute z-50 mt-2 w-44 rounded-control border-2 border-border bg-surface p-1.5 shadow-brutal",
              menuAlign === "right" ? "right-0" : "left-0"
            )}
          >
            {(Object.keys(statusConfig) as ItemStatus[]).map((key) => {
              const option = statusConfig[key];
              const isSelected = key === currentKey;

              return (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onStatusChange(key);
                    setIsOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left text-xs font-extrabold uppercase tracking-wide transition-colors",
                    isSelected
                      ? "bg-accent text-[#111]"
                      : "text-ink hover:bg-surface-2"
                  )}
                >
                  <StatusTile icon={option.icon} tile={option.tile} />
                  <span className="flex-1">{option.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 text-[#111]" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
