import React from "react";
import Link from "next/link";
import { Folder, Server, BookOpen, Layers, Cpu, Compass, Trash2 } from "lucide-react";
import { collectionAccent } from "@/lib/design";
import { NewBadge } from "@/components/ui/NewBadge";
import { cn } from "@/lib/utils";

export interface FolderCollection {
  id: string;
  name: string;
  color?: string | null;
  icon?: string | null;
  itemCount: number;
  newCount?: number;
}

function FolderGlyph({ icon, className }: { icon?: string | null; className?: string }) {
  switch (icon) {
    case "server":
      return <Server className={className} strokeWidth={2.5} />;
    case "code":
      return <BookOpen className={className} strokeWidth={2.5} />;
    case "layers":
      return <Layers className={className} strokeWidth={2.5} />;
    case "cpu":
      return <Cpu className={className} strokeWidth={2.5} />;
    case "compass":
      return <Compass className={className} strokeWidth={2.5} />;
    default:
      return <Folder className={className} strokeWidth={2.5} />;
  }
}

interface CollectionFolderCardProps {
  collection: FolderCollection;
  className?: string;
  /** Optional delete action; rendered as a sibling button so it is never nested in the link. */
  onDelete?: () => void;
}

/**
 * Folder-tab collection card from the reference photo: colored tab peeking
 * above the 2px card, colored icon tile, "N links" meta + real "N NEW" badge,
 * and the collection title at the bottom.
 */
export function CollectionFolderCard({
  collection,
  className,
  onDelete,
}: CollectionFolderCardProps) {
  const accent = collectionAccent(collection);
  const newCount = collection.newCount ?? 0;

  return (
    <div className={cn("group relative pt-3", className)}>
      <Link
        href={`/collections/${collection.id}`}
        aria-label={`${collection.name} — ${collection.itemCount} ${collection.itemCount === 1 ? "link" : "links"}${newCount > 0 ? `, ${newCount} new` : ""}`}
        className="block rounded-card"
      >
        {/* Folder tab overlapping the card's top edge */}
        <span
          aria-hidden="true"
          className="absolute left-5 top-0 h-9 w-[42%] max-w-[116px] rounded-t-[10px] border-2 border-border transition-transform duration-150 ease-out group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
          style={{ backgroundColor: accent }}
        />
        <div className="brutal-card relative z-10 flex min-h-[136px] flex-col justify-between p-3.5 transition-[transform,box-shadow] duration-150 ease-out group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:shadow-brutal-lg group-active:translate-x-[1px] group-active:translate-y-[1px] group-active:shadow-brutal-xs sm:min-h-[152px] sm:p-4">
          <div className="flex items-start gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile border-2 border-[#111] sm:h-10 sm:w-10"
              style={{ backgroundColor: accent }}
            >
              <FolderGlyph
                icon={collection.icon}
                className="h-[18px] w-[18px] text-[#111] sm:h-5 sm:w-5"
              />
            </span>
            <div
              className={cn(
                "flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 pt-0.5",
                onDelete && "pr-9"
              )}
            >
              <span className="text-[11px] font-bold leading-none text-muted">
                {collection.itemCount} {collection.itemCount === 1 ? "link" : "links"}
              </span>
              {newCount > 0 && <NewBadge count={newCount} />}
            </div>
          </div>
          <h3 className="mt-4 line-clamp-2 text-sm font-extrabold leading-snug tracking-tight text-ink sm:text-[15px]">
            {collection.name}
          </h3>
        </div>
      </Link>

      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${collection.name}`}
          title="Delete collection"
          className="absolute right-3.5 top-[30px] z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border-2 border-border bg-surface text-ink shadow-brutal-xs transition-colors hover:border-danger hover:text-danger focus-visible:opacity-100 sm:right-4 sm:top-[32px] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
