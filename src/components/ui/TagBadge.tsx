"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { tagAccent } from "@/lib/design";
import { X } from "lucide-react";

interface TagBadgeProps {
  name: string;
  color?: string | null;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
  size?: "sm" | "md";
}

export function TagBadge({
  name,
  color,
  onClick,
  onRemove,
  className,
  size = "sm",
}: TagBadgeProps) {
  const formattedName = name.startsWith("#") ? name : `#${name}`;
  const accent = tagAccent({ name, color });

  return (
    <span
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-badge border-2 border-border bg-surface font-bold leading-none text-ink transition-colors",
        size === "sm" ? "px-1.5 py-1 text-[11px]" : "px-2 py-1.5 text-xs",
        onClick && "cursor-pointer hover:bg-surface-2",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-[2px] border border-[#111]"
        style={{ backgroundColor: accent }}
      />
      <span>{formattedName}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${formattedName}`}
          className="ml-0.5 rounded-[3px] text-muted transition-colors hover:text-ink focus-visible:outline-2"
        >
          <X className="h-3 w-3" strokeWidth={3} />
        </button>
      )}
    </span>
  );
}
