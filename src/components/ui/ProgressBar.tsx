"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface ProgressBarProps {
  progress: number;
  onProgressChange?: (newProgress: number) => void;
  showText?: boolean;
  interactive?: boolean;
  className?: string;
  size?: "sm" | "md";
}

export function ProgressBar({
  progress,
  onProgressChange,
  showText = true,
  interactive = false,
  className,
  size = "md",
}: ProgressBarProps) {
  const clampedProgress = Math.min(100, Math.max(0, Math.round(progress)));

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (onProgressChange) {
      onProgressChange(parseInt(e.target.value, 10));
    }
  };

  return (
    <div
      className={cn("flex w-full items-center gap-2", className)}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative flex flex-1 items-center">
        <div
          className={cn(
            "relative w-full overflow-hidden rounded-full border-2 border-border bg-surface-2",
            size === "sm" ? "h-3" : "h-4"
          )}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              clampedProgress >= 100
                ? "bg-success"
                : clampedProgress > 0
                  ? "bg-accent"
                  : "bg-transparent"
            )}
            style={{ width: `${clampedProgress}%` }}
          />
        </div>

        {interactive && onProgressChange && (
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={clampedProgress}
            onChange={handleSliderChange}
            aria-label={`Progress: ${clampedProgress}%`}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            title={`Progress: ${clampedProgress}% (click or drag to change)`}
          />
        )}
      </div>

      {showText && (
        <span className="shrink-0 text-[11px] font-extrabold tabular-nums text-ink">
          {clampedProgress}%
        </span>
      )}
    </div>
  );
}
