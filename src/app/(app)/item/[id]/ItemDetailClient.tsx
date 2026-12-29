"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ItemWithDetails } from "@/lib/services/items.service";
import { StatusBadge, ItemStatus } from "@/components/ui/StatusBadge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { TagBadge } from "@/components/ui/TagBadge";
import { NewBadge } from "@/components/ui/NewBadge";
import {
  ArrowLeft,
  Star,
  ExternalLink,
  Check,
  Archive,
  Trash2,
  FileText,
  Clock,
  Calendar,
  Tag as TagIcon,
  Folder,
  Loader2,
  Save,
} from "lucide-react";
import { cn, formatTimeAgo, formatDuration, safeExternalUrl } from "@/lib/utils";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { collectionAccent, isNewItem } from "@/lib/design";

interface ItemDetailClientProps {
  initialItem: ItemWithDetails;
  availableTags: Array<{ id: string; name: string; color: string | null }>;
  availableCollections: Array<{ id: string; name: string; color: string | null }>;
}

const panelClass = "brutal-card space-y-3 p-4 sm:p-5";
const panelHeadingClass =
  "flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-muted";

export function ItemDetailClient({
  initialItem,
  availableTags,
  availableCollections,
}: ItemDetailClientProps) {
  const router = useRouter();
  const [item, setItem] = useState<ItemWithDetails>(initialItem);

  // Editable fields
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description || "");
  const [noteContent, setNoteContent] = useState(item.notes?.[0]?.content || "");
  const [tagInput, setTagInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteSavedNotice, setNoteSavedNotice] = useState(false);

  const handleStatusChange = async (newStatus: ItemStatus) => {
    // Finishing an item also completes its progress (server enforces the same rule).
    setItem((prev) => ({
      ...prev,
      status: newStatus,
      ...(newStatus === "FINISHED" ? { progress: 100 } : {}),
    }));
    try {
      await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleFavoriteToggle = async () => {
    const nextFav = !item.isFavorite;
    setItem((prev) => ({ ...prev, isFavorite: nextFav }));
    try {
      await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: nextFav }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleProgressChange = async (newProgress: number) => {
    setItem((prev) => {
      if (newProgress === 100) return { ...prev, progress: newProgress, status: "FINISHED" };
      if (prev.status === "FINISHED") {
        return {
          ...prev,
          progress: newProgress,
          status: newProgress > 0 ? "IN_PROGRESS" : "WANT_TO_READ",
        };
      }
      return { ...prev, progress: newProgress };
    });
    try {
      await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress: newProgress }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveDetails = async () => {
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description }),
      });
      if (res.ok) {
        const data = await res.json();
        setItem(data.item);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      const res = await fetch(`/api/items/${item.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: noteContent }),
      });
      if (res.ok) {
        setNoteSavedNotice(true);
        setTimeout(() => setNoteSavedNotice(false), 2000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddTag = async (tagIdOrName: string) => {
    // If it's an existing tag ID
    const existing = availableTags.find((t) => t.id === tagIdOrName || t.name === tagIdOrName);
    const tagIds = item.tags.map((t) => t.id);

    if (existing && !tagIds.includes(existing.id)) {
      tagIds.push(existing.id);
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagIds }),
      });
      if (res.ok) {
        const data = await res.json();
        setItem(data.item);
      }
    } else if (!existing && tagIdOrName.trim()) {
      // Create new tag first
      const newTagRes = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tagIdOrName.trim() }),
      });
      if (newTagRes.ok) {
        const tagData = await newTagRes.json();
        tagIds.push(tagData.tag.id);
        const res = await fetch(`/api/items/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tagIds }),
        });
        if (res.ok) {
          const data = await res.json();
          setItem(data.item);
        }
      }
    }
    setTagInput("");
  };

  const handleRemoveTag = async (tagId: string) => {
    const tagIds = item.tags.filter((t) => t.id !== tagId).map((t) => t.id);
    const res = await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tagIds }),
    });
    if (res.ok) {
      const data = await res.json();
      setItem(data.item);
    }
  };

  const handleToggleCollection = async (collectionId: string) => {
    let colIds = item.collections.map((c) => c.id);
    if (colIds.includes(collectionId)) {
      colIds = colIds.filter((id) => id !== collectionId);
    } else {
      colIds.push(collectionId);
    }

    const res = await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collectionIds: colIds }),
    });
    if (res.ok) {
      const data = await res.json();
      setItem(data.item);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to permanently delete this item?")) return;
    try {
      await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      router.push("/inbox");
      router.refresh();
    } catch (e) {
      console.error(e);
    }
  };

  const formattedDuration = formatDuration(item.duration, item.durationIsEstimate);
  const isNew = isNewItem(item.savedAt);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* The editable title field below is the visible heading; expose the same title as the page heading. */}
      <h1 className="sr-only">{title || item.title}</h1>

      {/* Top Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => router.back()}
          className="btn-secondary h-9 self-start px-3 text-xs"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          <span>Back to items</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Favorite Star */}
          <button
            type="button"
            onClick={handleFavoriteToggle}
            aria-label={item.isFavorite ? "Remove favorite" : "Mark as favorite"}
            aria-pressed={item.isFavorite}
            title={item.isFavorite ? "Remove favorite" : "Mark as favorite"}
            className={cn(
              "icon-btn h-9 w-9",
              item.isFavorite && "bg-accent text-[#111] hover:bg-accent"
            )}
          >
            <Star
              className="h-4 w-4"
              strokeWidth={2.5}
              fill={item.isFavorite ? "currentColor" : "none"}
            />
          </button>

          {/* Mark Finished */}
          <button
            type="button"
            onClick={() => handleStatusChange("FINISHED")}
            aria-pressed={item.status === "FINISHED"}
            className={cn(
              "btn-secondary h-9 px-3 text-xs",
              item.status === "FINISHED" && "bg-success-soft hover:bg-success-soft"
            )}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            <span>Mark Finished</span>
          </button>

          {/* Archive */}
          <button
            type="button"
            onClick={() => handleStatusChange("ARCHIVED")}
            aria-pressed={item.status === "ARCHIVED"}
            className={cn(
              "btn-secondary h-9 px-3 text-xs",
              item.status === "ARCHIVED" && "bg-surface-2"
            )}
          >
            <Archive className="h-3.5 w-3.5" strokeWidth={2.75} />
            <span>Archive</span>
          </button>

          {/* Open Original */}
          <a
            href={safeExternalUrl(item.url)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary h-9 px-3 text-xs"
          >
            <span>Open Original</span>
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.75} />
          </a>
        </div>
      </div>

      {/* Main Grid: Left content, Right metadata panel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left Column: Media, Details & Notes */}
        <div className="space-y-5 lg:col-span-2">
          {/* Thumbnail / Hero */}
          {item.thumbnailUrl && (
            <div className="relative aspect-video overflow-hidden rounded-card border-2 border-border bg-surface-2 shadow-brutal">
              <RemoteImage
                src={item.thumbnailUrl}
                alt=""
                fill
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="object-cover"
              />
              {isNew && (
                <span className="absolute left-3 top-3">
                  <NewBadge />
                </span>
              )}
            </div>
          )}

          {/* Editable Title & Description */}
          <div className="brutal-card space-y-3 p-4 sm:p-5">
            <div className="space-y-2.5">
              <label htmlFor="item-title" className="sr-only">
                Title
              </label>
              <input
                id="item-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleSaveDetails}
                placeholder="Title"
                className="field text-lg font-extrabold tracking-tight sm:text-xl"
              />

              <label htmlFor="item-description" className="sr-only">
                Description
              </label>
              <textarea
                id="item-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleSaveDetails}
                placeholder="Add description..."
                className="field min-h-[76px] resize-none text-xs font-medium leading-relaxed"
              />
            </div>
            <p className="text-[11px] font-semibold text-muted">
              Changes save automatically when you leave a field.
            </p>
          </div>

          {/* Reading/Watching Progress Section */}
          <div className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold tracking-tight text-ink">
                Consumption Progress
              </h2>
              <span className="text-[11px] font-semibold text-muted">Drag slider to update</span>
            </div>
            <ProgressBar
              progress={item.progress}
              onProgressChange={handleProgressChange}
              interactive={true}
              size="md"
            />
          </div>

          {/* Personal Notes Section */}
          <div className={panelClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold tracking-tight text-ink">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border-2 border-[#111] bg-pink text-[#111]">
                  <FileText className="h-3.5 w-3.5" strokeWidth={2.75} />
                </span>
                <span>Personal Notes</span>
              </h2>
              <div className="flex items-center gap-2">
                {noteSavedNotice && (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1 rounded-badge border-2 border-border bg-success-soft px-2 py-1 text-[11px] font-extrabold text-ink"
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                    Saved
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSaveNote}
                  disabled={savingNote}
                  className="btn-primary h-9 px-3 text-xs"
                >
                  {savingNote ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.75} />
                  ) : (
                    <Save className="h-3.5 w-3.5" strokeWidth={2.75} />
                  )}
                  <span>Save Note</span>
                </button>
              </div>
            </div>

            <label htmlFor="item-note" className="sr-only">
              Personal note
            </label>
            <textarea
              id="item-note"
              rows={6}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write your key takeaways, timestamp notes, or code snippets here... (Searchable in ⌘K)"
              className="field min-h-[140px] resize-y leading-relaxed"
            />
          </div>
        </div>

        {/* Right Column: Metadata Sidebar */}
        <div className="space-y-5">
          {/* Status & Attributes Card */}
          <div className={panelClass}>
            <h2 className={panelHeadingClass}>Attributes</h2>

            <div className="space-y-3">
              {/* Status */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-muted">Status</span>
                <StatusBadge
                  status={item.status}
                  onStatusChange={handleStatusChange}
                  menuAlign="right"
                />
              </div>

              {/* Content Type */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-muted">Type</span>
                <span className="font-extrabold capitalize text-ink">{item.type}</span>
              </div>

              {/* Estimated Duration */}
              {formattedDuration && (
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-muted">
                    <Clock className="h-3.5 w-3.5" strokeWidth={2.75} />
                    <span>Duration</span>
                  </span>
                  <span className="font-extrabold text-ink">{formattedDuration}</span>
                </div>
              )}

              {/* Saved Date */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="flex items-center gap-1.5 font-bold text-muted">
                  <Calendar className="h-3.5 w-3.5" strokeWidth={2.75} />
                  <span>Saved</span>
                </span>
                <span className="font-extrabold text-ink">{formatTimeAgo(item.savedAt)}</span>
              </div>

              {/* Domain */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-muted">Domain</span>
                <span className="max-w-[60%] truncate font-mono text-[11px] font-bold text-ink">
                  {item.domain}
                </span>
              </div>
            </div>
          </div>

          {/* Tags Manager Card */}
          <div className={panelClass}>
            <h2 className={panelHeadingClass}>
              <TagIcon className="h-3.5 w-3.5" strokeWidth={2.75} />
              <span>Tags</span>
            </h2>

            {item.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {item.tags.map((tag) => (
                  <TagBadge
                    key={tag.id}
                    name={tag.name}
                    color={tag.color}
                    size="md"
                    onRemove={() => handleRemoveTag(tag.id)}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs font-semibold text-muted">No tags yet. Add one below.</p>
            )}

            {/* Add Tag Input */}
            <div>
              <label htmlFor="item-tag-input" className="sr-only">
                Add tag
              </label>
              <input
                id="item-tag-input"
                type="text"
                placeholder="Type tag & hit Enter..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && tagInput.trim()) {
                    e.preventDefault();
                    handleAddTag(tagInput.trim());
                  }
                }}
                className="field text-xs"
              />
            </div>
          </div>

          {/* Collections Card */}
          <div className={panelClass}>
            <h2 className={panelHeadingClass}>
              <Folder className="h-3.5 w-3.5" strokeWidth={2.75} />
              <span>Collections</span>
            </h2>

            {availableCollections.length === 0 ? (
              <p className="text-xs font-semibold text-muted">No collections yet.</p>
            ) : (
              <div className="space-y-2">
                {availableCollections.map((col) => {
                  const isAssigned = item.collections.some((c) => c.id === col.id);
                  const accent = collectionAccent(col);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleToggleCollection(col.id)}
                      aria-pressed={isAssigned}
                      className={cn(
                        "press flex w-full cursor-pointer items-center justify-between gap-2 rounded-control border-2 px-3 py-2 text-left text-xs font-extrabold transition-colors",
                        isAssigned
                          ? "border-border bg-accent text-[#111] shadow-brutal-xs"
                          : "border-border/30 bg-surface text-muted hover:border-border hover:bg-surface-2 hover:text-ink"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-3 w-3 shrink-0 rounded-[3px] border border-[#111]"
                          style={{ backgroundColor: accent }}
                        />
                        <span className="truncate">{col.name}</span>
                      </span>
                      {isAssigned && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#111]" strokeWidth={3} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Danger Zone: Delete Item */}
          <button
            type="button"
            onClick={handleDelete}
            className="press flex w-full cursor-pointer items-center justify-center gap-2 rounded-control border-2 border-border bg-surface px-3 py-2.5 text-xs font-extrabold text-ink shadow-brutal-xs transition-colors hover:border-danger hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={2.75} />
            <span>Delete Saved Item</span>
          </button>
        </div>
      </div>
    </div>
  );
}
