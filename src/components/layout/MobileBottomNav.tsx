"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Inbox, Folder, Star, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavActive } from "./nav-items";

interface MobileBottomNavProps {
  onOpenQuickSave: () => void;
}

const ITEMS = [
  { label: "Home", href: "/dashboard", icon: Compass, tile: "bg-yellow" },
  { label: "Inbox", href: "/inbox", icon: Inbox, tile: "bg-blue" },
  { label: "Collections", href: "/collections", icon: Folder, tile: "bg-orange" },
  { label: "Favorites", href: "/favorites", icon: Star, tile: "bg-pink" },
] as const;

/** Mobile bottom navigation (<768px) with a raised yellow quick-save button. */
export function MobileBottomNav({ onOpenQuickSave }: MobileBottomNavProps) {
  const pathname = usePathname();
  const [home, inbox, collections, favorites] = ITEMS;

  const renderLink = (item: (typeof ITEMS)[number]) => {
    const isActive = isNavActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        className="flex min-w-0 flex-col items-center justify-center gap-1 py-1.5"
      >
        <span
          className={cn(
            "flex h-7 w-8 items-center justify-center rounded-[8px] border-2 border-[#111] transition-[transform,box-shadow] duration-150",
            item.tile,
            isActive && "-translate-y-0.5 shadow-brutal-xs"
          )}
        >
          <Icon className="h-3.5 w-3.5 text-[#111]" strokeWidth={2.75} />
        </span>
        <span
          className={cn(
            "max-w-full truncate text-[10px] leading-none tracking-tight",
            isActive ? "font-extrabold text-ink" : "font-bold text-muted"
          )}
        >
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Mobile primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
        {renderLink(home)}
        {renderLink(inbox)}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onOpenQuickSave}
            aria-label="Quick save a link"
            title="Quick save a link"
            className="btn-primary !h-12 !w-12 !p-0"
          >
            <Plus className="h-6 w-6" strokeWidth={3} />
          </button>
        </div>
        {renderLink(collections)}
        {renderLink(favorites)}
      </div>
    </nav>
  );
}
