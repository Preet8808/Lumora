import React from "react";
import { cn } from "@/lib/utils";

interface NewBadgeProps {
  /** When provided, renders e.g. `3 NEW`; otherwise just `NEW`. */
  count?: number;
  className?: string;
}

/** Yellow recency badge; callers decide freshness via `isNewItem()`/`newCount`. */
export function NewBadge({ count, className }: NewBadgeProps) {
  return (
    <span className={cn("badge-new", className)}>
      {count !== undefined ? `${count} NEW` : "NEW"}
    </span>
  );
}
