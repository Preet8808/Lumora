"use client";

import React, { useCallback, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppSidebar } from "./AppSidebar";
import { AppHeader } from "./AppHeader";
import { MobileTopBar } from "./MobileTopBar";
import { MobileBottomNav } from "./MobileBottomNav";
import { QuickSaveContext, type QuickSaveSeed } from "./quick-save-context";
import { QuickSaveModal } from "@/components/dialogs/QuickSaveModal";
import { SearchCommandModal } from "@/components/dialogs/SearchCommandModal";
import { KeyboardShortcutsModal } from "@/components/dialogs/KeyboardShortcutsModal";

interface AppShellProps {
  children: React.ReactNode;
  user: {
    id: string;
    email: string;
    name: string | null;
  };
  initialStats?: {
    inbox: number;
    continue: number;
    favorites: number;
    collections: number;
    tags: number;
    archive: number;
  };
}

export function AppShell({ children, user, initialStats }: AppShellProps) {
  const router = useRouter();
  const [stats, setStats] = useState(initialStats);
  const [isQuickSaveOpen, setIsQuickSaveOpen] = useState(false);
  const [quickSaveSeed, setQuickSaveSeed] = useState<QuickSaveSeed | undefined>(undefined);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  const openQuickSave = useCallback((seed?: QuickSaveSeed) => {
    setQuickSaveSeed(seed);
    setIsQuickSaveOpen(true);
  }, []);

  const closeQuickSave = useCallback(() => {
    setIsQuickSaveOpen(false);
    setQuickSaveSeed(undefined);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInputFocused =
        activeTag === "input" ||
        activeTag === "textarea" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      // ⌘K / Ctrl+K always triggers search
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
        return;
      }

      if (isInputFocused) return;

      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        openQuickSave();
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        router.push("/inbox");
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        router.push("/favorites");
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        router.push("/collections");
      } else if (e.key === "a" || e.key === "A") {
        e.preventDefault();
        router.push("/archive");
      } else if (e.key === "?") {
        e.preventDefault();
        setIsShortcutsOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, openQuickSave]);

  const refreshStats = useCallback(async () => {
    try {
      const res = await fetch("/api/items?limit=1");
      if (res.ok) {
        const data = await res.json();
        if (data.stats) setStats(data.stats);
      }
    } catch {
      // Stats refresh is best-effort; the next navigation refreshes them.
    }
  }, []);

  const handleItemSaved = useCallback(() => {
    refreshStats();
    router.refresh();
  }, [refreshStats, router]);

  const handleLogout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }, [router]);

  const handleLogoutAll = useCallback(async () => {
    await fetch("/api/auth/logout-all", { method: "POST" });
    router.push("/login");
    router.refresh();
  }, [router]);

  return (
    <QuickSaveContext.Provider value={{ openQuickSave }}>
      <div className="flex min-h-screen bg-bg text-ink antialiased">
        <AppSidebar
          user={user}
          stats={stats}
          onOpenQuickSave={() => openQuickSave()}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onLogout={handleLogout}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader
            userName={user.name}
            userEmail={user.email}
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenQuickSave={() => openQuickSave()}
            onLogout={handleLogout}
            onLogoutAll={handleLogoutAll}
          />

          <MobileTopBar
            user={user}
            stats={stats}
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
            onLogout={handleLogout}
            onLogoutAll={handleLogoutAll}
          />

          <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-28 pt-3 md:px-6 md:pb-12 md:pt-6 lg:px-8 lg:pt-8">
            {children}
          </main>
        </div>

        <MobileBottomNav onOpenQuickSave={() => openQuickSave()} />
      </div>

      <QuickSaveModal
        isOpen={isQuickSaveOpen}
        onClose={closeQuickSave}
        onItemSaved={handleItemSaved}
        initialUrl={quickSaveSeed?.url}
        initialMetadata={quickSaveSeed?.metadata}
      />

      <SearchCommandModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      <KeyboardShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
    </QuickSaveContext.Provider>
  );
}
