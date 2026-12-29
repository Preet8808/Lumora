import React from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Compass,
  Cpu,
  Folder,
  Inbox,
  KeyRound,
  Layers,
  Loader2,
  Play,
  Server,
  Star,
  Tag,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type PageIconName =
  | "inbox"
  | "star"
  | "play"
  | "archive"
  | "folder"
  | "server"
  | "code"
  | "layers"
  | "cpu"
  | "compass"
  | "tag"
  | "key";

const PAGE_ICONS: Record<PageIconName, { icon: LucideIcon; fill?: boolean }> = {
  inbox: { icon: Inbox },
  star: { icon: Star, fill: true },
  play: { icon: Play, fill: true },
  archive: { icon: Archive },
  folder: { icon: Folder },
  server: { icon: Server },
  code: { icon: BookOpen },
  layers: { icon: Layers },
  cpu: { icon: Cpu },
  compass: { icon: Compass },
  tag: { icon: Tag },
  key: { icon: KeyRound },
};

const COLLECTION_ICON_NAMES: ReadonlySet<string> = new Set([
  "folder",
  "server",
  "code",
  "layers",
  "cpu",
  "compass",
]);

/** Maps a stored collection `icon` value onto a valid PageIconName. */
export function collectionPageIcon(icon: string | null | undefined): PageIconName {
  return icon && COLLECTION_ICON_NAMES.has(icon) ? (icon as PageIconName) : "folder";
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Icon shown in the colored tile. */
  icon?: PageIconName;
  /** Tailwind background class for the icon tile (defaults to accent yellow). */
  tile?: string;
  /** Hex fill override for the icon tile (collections/tags); border/glyph stay black. */
  accent?: string;
  /** Count pill next to the title. */
  count?: number;
  /** Shows a small spinner next to the title while paginated data reloads. */
  loading?: boolean;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  /** Optional toolbar row rendered below the heading. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Neo-brutalist page heading shared by the app routes: colored icon tile,
 * extrabold title, muted subtitle, optional count pill, back pill and actions.
 */
export function PageHeader({
  title,
  subtitle,
  icon,
  tile,
  accent,
  count,
  loading = false,
  backHref,
  backLabel,
  actions,
  children,
  className,
}: PageHeaderProps) {
  const glyph = icon ? PAGE_ICONS[icon] : null;
  const Icon = glyph?.icon;

  return (
    <header className={cn("space-y-5", className)}>
      {backHref && (
        <Link
          href={backHref}
          className="press inline-flex h-9 items-center gap-1.5 rounded-control border-2 border-border bg-surface px-3 text-xs font-extrabold text-ink shadow-brutal-xs hover:bg-surface-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={3} />
          <span>{backLabel ?? "Back"}</span>
        </Link>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-tile border-2 border-[#111] text-[#111] shadow-brutal-xs",
                !accent && (tile ?? "bg-accent")
              )}
              style={accent ? { backgroundColor: accent } : undefined}
            >
              <Icon
                className="h-5 w-5"
                strokeWidth={2.75}
                fill={glyph?.fill ? "currentColor" : "none"}
              />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-[26px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[30px]">
                {title}
              </h1>
              {typeof count === "number" && (
                <span className="rounded-badge border-2 border-border bg-surface px-2 py-0.5 text-xs font-extrabold tabular-nums text-ink shadow-brutal-xs">
                  {count}
                </span>
              )}
              {loading && (
                <Loader2
                  className="h-4 w-4 animate-spin text-muted"
                  aria-hidden="true"
                />
              )}
            </div>
            {subtitle && (
              <p className="mt-1 text-xs font-semibold leading-snug text-muted sm:text-[13px]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>

      {children}
    </header>
  );
}
