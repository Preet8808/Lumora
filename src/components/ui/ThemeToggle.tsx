"use client";

import React, { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Sun, Moon } from "lucide-react";
import { cn } from "@/lib/utils";

// Hydration-safe "is mounted" flag without calling setState inside an effect.
const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  if (!mounted) {
    return <div className={cn("icon-btn", className)} aria-hidden="true" />;
  }

  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn("icon-btn", className)}
      title={label}
      aria-label={label}
    >
      {isDark ? (
        <Sun className="h-[18px] w-[18px] text-ink" strokeWidth={2.5} />
      ) : (
        <Moon className="h-[18px] w-[18px] text-ink" strokeWidth={2.5} />
      )}
    </button>
  );
}
