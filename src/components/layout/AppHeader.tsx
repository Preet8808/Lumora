"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  LogOut,
  KeyRound,
  ChevronDown,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { initialsFor } from "./nav-items";

interface AppHeaderProps {
  userName?: string | null;
  userEmail: string;
  onOpenSearch: () => void;
  onOpenQuickSave: () => void;
  onLogout: () => void;
  onLogoutAll: () => void;
}

/** Desktop top bar (≥768px). Mobile gets `MobileTopBar` instead. */
export function AppHeader({
  userName,
  userEmail,
  onOpenSearch,
  onOpenQuickSave,
  onLogout,
  onLogoutAll,
}: AppHeaderProps) {
  const [showUserMenu, setShowUserMenu] = useState(false);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  return (
    <header className="sticky top-0 z-30 hidden h-16 shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-bg/95 px-4 backdrop-blur md:flex lg:px-8">
      {/* Greeting */}
      <div className="min-w-0">
        <h2 className="truncate text-sm font-extrabold tracking-tight text-ink lg:text-base">
          {getGreeting()}, {userName?.split(" ")[0] || "Friend"}
        </h2>
        <p className="hidden truncate text-[11px] font-medium text-muted lg:block">
          Your personal second-brain inbox for the internet
        </p>
      </div>

      {/* Search, quick save, theme, account */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          title="Search library (⌘K)"
          className="flex h-10 cursor-pointer items-center gap-2 rounded-control border-2 border-border bg-surface px-2.5 text-xs font-bold text-muted shadow-brutal-xs transition-[background-color,transform,box-shadow] hover:bg-surface-2 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        >
          <Search className="h-4 w-4 text-ink" strokeWidth={2.75} />
          <span className="hidden lg:inline">Search library...</span>
          <kbd className="ml-1">⌘K</kbd>
        </button>

        <button
          type="button"
          onClick={onOpenQuickSave}
          title="Save something (N)"
          className="btn-primary h-10 !gap-1.5 px-2.5 text-xs lg:px-3.5"
        >
          <Plus className="h-4 w-4" strokeWidth={3} />
          <span className="hidden lg:inline">Save</span>
        </button>

        <ThemeToggle />

        {/* Account dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowUserMenu(!showUserMenu)}
            aria-haspopup="menu"
            aria-expanded={showUserMenu}
            aria-label="Account menu"
            className="flex h-10 cursor-pointer items-center gap-1 rounded-control border-2 border-border bg-accent px-1.5 text-xs font-black text-[#111] shadow-brutal-xs transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
          >
            <span className="flex h-6 w-6 items-center justify-center">
              {userName ? initialsFor(userName, userEmail).slice(0, 1) : "?"}
            </span>
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={3} />
          </button>

          {showUserMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-56 rounded-control border-2 border-border bg-surface p-1.5 shadow-brutal"
              >
                <div className="rounded-[8px] bg-bg px-2.5 py-2">
                  <p className="truncate text-xs font-extrabold text-ink">{userName || "User"}</p>
                  <p className="truncate text-[10px] font-medium text-muted">{userEmail}</p>
                </div>

                <div className="mt-1 space-y-0.5">
                  <Link
                    href="/settings/api-keys"
                    role="menuitem"
                    onClick={() => setShowUserMenu(false)}
                    className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-2"
                  >
                    <KeyRound className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>API keys &amp; extension</span>
                  </Link>
                </div>

                <div className="mt-1 space-y-0.5 border-t-2 border-border/15 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowUserMenu(false);
                      onLogout();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-2"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>Sign out</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowUserMenu(false);
                      onLogoutAll();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-2 text-xs font-bold text-danger transition-colors hover:bg-red/10"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>Sign out of all devices</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
