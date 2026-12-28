"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "brutal-card mx-auto my-8 flex max-w-lg flex-col items-center justify-center p-8 text-center md:p-12",
        className
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-tile border-2 border-border bg-accent text-[#111] shadow-brutal-xs">
        <Icon className="h-6 w-6" strokeWidth={2.5} />
      </div>
      <h3 className="mb-1.5 text-base font-extrabold tracking-tight text-ink">{title}</h3>
      <p className="mb-5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="btn-primary px-4 py-2.5 text-sm">
          {actionLabel}
        </button>
      )}
    </div>
  );
}
