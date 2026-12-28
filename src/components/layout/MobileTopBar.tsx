"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Settings,
  Inbox,
  Search,
  X,
  KeyRound,
  HelpCircle,
  LogOut,
  SunMoon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NAV_ITEMS, isNavActive, initialsFor, type ShellStats } from "./nav-items";

interface MobileTopBarProps {
  user: {
    name: string | null;
    email: string;
  };
  stats?: ShellStats;
  onOpenSearch: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
  onLogoutAll: () => void;
}

/** Mobile top bar (<768px): gear (profile sheet) left; inbox + search right. */
export function MobileTopBar({
  user,
  stats,
  onOpenSearch,
  onOpenShortcuts,
  onLogout,
  onLogoutAll,
}: MobileTopBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-bg px-4 pb-2 pt-3 md:hidden">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-label="Open profile and menu"
          aria-haspopup="dialog"
          className="icon-btn"
        >
          <Settings className="h-[18px] w-[18px]" strokeWidth={2.5} />
        </button>

        <div className="flex items-center gap-2">
          <Link href="/inbox" aria-label="Inbox" title="Inbox" className="icon-btn relative">
            <Inbox className="h-[18px] w-[18px]" strokeWidth={2.5} />
            {stats && stats.inbox > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#111] bg-accent px-1 text-[9px] font-black leading-none text-[#111]">
                {stats.inbox > 99 ? "99+" : stats.inbox}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search library"
            title="Search library"
            className="icon-btn"
          >
            <Search className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </button>
        </div>
      </header>

      {sheetOpen && (
        <ProfileSheet
          user={user}
          onClose={() => setSheetOpen(false)}
          onOpenShortcuts={() => {
            setSheetOpen(false);
            onOpenShortcuts();
          }}
          onLogout={onLogout}
          onLogoutAll={onLogoutAll}
        />
      )}
    </>
  );
}

function ProfileSheet({
  user,
  onClose,
  onOpenShortcuts,
  onLogout,
  onLogoutAll,
}: {
  user: { name: string | null; email: string };
  onClose: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
  onLogoutAll: () => void;
}) {
  const pathname = usePathname();

  return (
    <div
      className="fixed inset-0 z-50 md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Profile and navigation"
    >
      <div className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-sm" onClick={onClose} />

      <div className="animate-sheet-in absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col border-r-2 border-border bg-surface shadow-brutal-lg">
        {/* Profile header */}
        <div className="flex items-center gap-3 border-b-2 border-border p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-tile border-2 border-border bg-accent text-sm font-black text-[#111] shadow-brutal-xs">
            {initialsFor(user.name, user.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold tracking-tight text-ink">
              {user.name || "Saved writer"}
            </p>
            <p className="truncate text-[11px] font-medium text-muted">{user.email}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu" className="icon-btn h-9 w-9">
            <X className="h-4 w-4" strokeWidth={3} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Mobile primary">
          {NAV_ITEMS.map((item) => {
            const isActive = isNavActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-control border-2 px-2.5 text-sm font-bold transition-colors",
                  isActive
                    ? "border-border bg-accent text-[#111] shadow-brutal-xs"
                    : "border-transparent text-ink hover:border-border hover:bg-bg"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border-2 border-[#111]",
                    item.tile
                  )}
                >
                  <Icon className="h-4 w-4 text-[#111]" strokeWidth={2.75} />
                </span>
                <span className="flex-1">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Secondary actions */}
        <div className="space-y-1.5 border-t-2 border-border p-3">
          <Link
            href="/settings/api-keys"
            onClick={onClose}
            className="flex h-10 items-center gap-2.5 rounded-control px-2.5 text-xs font-bold text-ink hover:bg-surface-2"
          >
            <KeyRound className="h-4 w-4" strokeWidth={2.5} />
            <span>API keys &amp; extension</span>
          </Link>
          <div className="flex h-10 items-center justify-between rounded-control px-2.5 text-xs font-bold text-ink">
            <span className="flex items-center gap-2.5">
              <SunMoon className="h-4 w-4" strokeWidth={2.5} />
              <span>Theme</span>
            </span>
            <ThemeToggle className="!h-8 !w-8" />
          </div>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-control px-2.5 text-xs font-bold text-ink hover:bg-surface-2"
          >
            <HelpCircle className="h-4 w-4" strokeWidth={2.5} />
            <span>Keyboard shortcuts</span>
            <kbd className="ml-auto">?</kbd>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-control px-2.5 text-xs font-bold text-ink hover:bg-surface-2"
          >
            <LogOut className="h-4 w-4" strokeWidth={2.5} />
            <span>Sign out</span>
          </button>
          <button
            type="button"
            onClick={onLogoutAll}
            className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-control px-2.5 text-xs font-bold text-danger hover:bg-red/10"
          >
            <LogOut className="h-4 w-4" strokeWidth={2.5} />
            <span>Sign out of all devices</span>
          </button>
        </div>
      </div>
    </div>
  );
}
