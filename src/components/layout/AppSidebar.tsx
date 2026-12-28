"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Plus, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NAV_ITEMS, isNavActive, initialsFor, type ShellStats } from "./nav-items";

interface AppSidebarProps {
  user: {
    name: string | null;
    email: string;
  };
  stats?: ShellStats;
  onOpenQuickSave: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
}

/**
 * Desktop sidebar: full 256px rail at ≥1024px, icon-only 80px rail at 768–1023px.
 */
export function AppSidebar({
  user,
  stats,
  onOpenQuickSave,
  onOpenShortcuts,
  onLogout,
}: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-20 shrink-0 select-none flex-col border-r-2 border-border bg-surface md:flex lg:w-64">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center justify-center border-b-2 border-border px-3 lg:justify-start lg:px-5">
          <Link href="/dashboard" className="group flex items-center gap-2.5" title="Lumora">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile border-2 border-border bg-accent text-base font-black text-[#111] shadow-brutal-xs transition-transform duration-150 group-hover:-translate-y-0.5">
              L
            </span>
            <span className="hidden lg:block">
              <span className="block text-sm font-extrabold leading-tight tracking-tight text-ink">
                Lumora
              </span>
              <span className="block text-[10px] font-semibold leading-tight text-muted">
                Save it for later
              </span>
            </span>
          </Link>
        </div>

        {/* Primary action */}
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={onOpenQuickSave}
            title="Save something (N)"
            className="btn-primary h-11 w-full !gap-2 !px-0 text-xs lg:!px-3"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            <span className="hidden lg:inline">Save something</span>
            <kbd className="ml-auto hidden !border-[#111] !shadow-none lg:inline-flex">N</kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="mt-3 flex flex-col gap-1 px-2.5 lg:px-3" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const isActive = isNavActive(pathname, item.href);
            const Icon = item.icon;
            const count = item.countKey && stats ? stats[item.countKey] : undefined;

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group flex h-10 items-center justify-center gap-2.5 rounded-control border-2 px-0 text-[13px] font-bold transition-[background-color,border-color,box-shadow,color] duration-150 lg:justify-start lg:px-2.5",
                  isActive
                    ? "border-border bg-accent text-[#111] shadow-brutal-xs"
                    : "border-transparent text-ink hover:border-border hover:bg-bg"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 border-[#111]",
                    item.tile
                  )}
                >
                  <Icon className="h-3.5 w-3.5 text-[#111]" strokeWidth={2.75} />
                </span>
                <span className={cn("hidden flex-1 truncate lg:inline", isActive && "font-extrabold")}>
                  {item.label}
                </span>
                {count !== undefined && count > 0 && (
                  <span
                    className={cn(
                      "hidden min-w-[22px] items-center justify-center rounded-full border border-border px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums lg:inline-flex",
                      isActive ? "bg-surface text-ink" : "bg-bg text-muted"
                    )}
                  >
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer: user chip, theme, shortcuts, sign out */}
      <div className="shrink-0 border-t-2 border-border p-2.5 lg:p-3">
        <div className="flex items-center justify-center gap-2 lg:mb-3 lg:justify-start lg:rounded-control lg:border-2 lg:border-border lg:bg-bg lg:px-2.5 lg:py-2">
          <span
            title={`${user.name || "Account"} · ${user.email}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border-2 border-border bg-pink text-xs font-black text-[#111]"
          >
            {initialsFor(user.name, user.email)}
          </span>
          <span className="hidden min-w-0 lg:block">
            <span className="block truncate text-xs font-extrabold leading-tight text-ink">
              {user.name || "Saved writer"}
            </span>
            <span className="block truncate text-[10px] font-medium leading-tight text-muted">
              {user.email}
            </span>
          </span>
        </div>

        <div className="mt-2 flex flex-col items-center gap-1.5 lg:mt-0 lg:flex-row lg:items-center lg:justify-between lg:gap-2">
          <div className="flex flex-col items-center gap-1.5 lg:flex-row lg:gap-2">
            <ThemeToggle className="h-9 w-9" />
            <button
              type="button"
              onClick={onOpenShortcuts}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
              className="icon-btn h-9 w-9"
            >
              <HelpCircle className="h-[18px] w-[18px]" strokeWidth={2.5} />
            </button>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="icon-btn h-9 w-9"
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </aside>
  );
}
