import {
  Archive,
  Compass,
  Folder,
  Inbox,
  Play,
  Star,
  Tag as TagIcon,
  type LucideIcon,
} from "lucide-react";

export interface ShellStats {
  inbox: number;
  continue: number;
  favorites: number;
  collections: number;
  tags: number;
  archive: number;
}

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Flat palette tile class behind the black glyph. */
  tile: string;
  countKey?: keyof ShellStats;
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: Compass, tile: "bg-yellow" },
  { label: "Inbox", href: "/inbox", icon: Inbox, tile: "bg-blue", countKey: "inbox" },
  { label: "Continue", href: "/continue", icon: Play, tile: "bg-success", countKey: "continue" },
  { label: "Favorites", href: "/favorites", icon: Star, tile: "bg-pink", countKey: "favorites" },
  { label: "Collections", href: "/collections", icon: Folder, tile: "bg-orange", countKey: "collections" },
  { label: "Tags", href: "/tags", icon: TagIcon, tile: "bg-gray", countKey: "tags" },
  { label: "Archive", href: "/archive", icon: Archive, tile: "bg-gray", countKey: "archive" },
];

export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function initialsFor(name: string | null | undefined, email: string): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
