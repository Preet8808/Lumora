"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Link as LinkIcon, Loader2, Check, Sparkles } from "lucide-react";
import { ExtractedMetadata } from "@/lib/metadata/extractor";
import type { ItemWithDetails } from "@/lib/services/items.service";
import { ItemStatus, StatusBadge } from "@/components/ui/StatusBadge";
import { TagBadge } from "@/components/ui/TagBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";

interface QuickSaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onItemSaved?: (item: ItemWithDetails) => void;
  /** Prefill from the dashboard quick-save bar. */
  initialUrl?: string;
  initialMetadata?: ExtractedMetadata | null;
}

/**
 * Mounts the form only while open so every open starts from clean state
 * (no state resets in an effect on close).
 */
export function QuickSaveModal(props: QuickSaveModalProps) {
  if (!props.isOpen) return null;
  return <QuickSaveModalContent {...props} />;
}

function QuickSaveModalContent({
  onClose,
  onItemSaved,
  initialUrl,
  initialMetadata,
}: QuickSaveModalProps) {
  const [url, setUrl] = useState(initialUrl ?? "");
  const [loading, setLoading] = useState(false);
  const [metadata, setMetadata] = useState<ExtractedMetadata | null>(initialMetadata ?? null);
  const [error, setError] = useState<string | null>(null);

  // Form Fields
  const [title, setTitle] = useState(initialMetadata?.title || "");
  const [description, setDescription] = useState(initialMetadata?.description || "");
  const [status, setStatus] = useState<ItemStatus>("INBOX");
  const [isFavorite, setIsFavorite] = useState(false);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  const handleFetchMetadata = async (targetUrl?: string) => {
    const urlToFetch = targetUrl || url;
    if (!urlToFetch.trim()) return;

    let normalized = urlToFetch.trim();
    if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
      normalized = "https://" + normalized;
      setUrl(normalized);
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: normalized }),
      });

      const data = await res.json();

      if (data.metadata) {
        setMetadata(data.metadata);
        setTitle(data.metadata.title || "");
        setDescription(data.metadata.description || "");
      } else if (data.fallback) {
        // Graceful fallback
        setTitle(new URL(normalized).hostname);
        setDescription("");
      } else if (data.error) {
        setError(data.error);
        setTitle(new URL(normalized).hostname);
      }
    } catch (err) {
      console.warn("Metadata error:", err);
      setError("Could not automatically fetch metadata. You can enter details manually.");
      try {
        setTitle(new URL(normalized).hostname);
      } catch {}
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!url.trim()) return;

    setSaving(true);
    setError(null);

    try {
      let finalUrl = url.trim();
      if (!finalUrl.startsWith("http://") && !finalUrl.startsWith("https://")) {
        finalUrl = "https://" + finalUrl;
      }

      let domain = "website";
      try {
        domain = new URL(finalUrl).hostname.replace(/^www\./, "");
      } catch {}

      const payload = {
        url: finalUrl,
        title: title.trim() || metadata?.title || domain,
        description: description.trim() || metadata?.description || "",
        domain: metadata?.domain || domain,
        type: metadata?.type || "website",
        thumbnailUrl: metadata?.thumbnailUrl || null,
        faviconUrl: metadata?.faviconUrl || null,
        author: metadata?.author || null,
        duration: metadata?.duration ?? null,
        durationIsEstimate: metadata?.durationIsEstimate ?? false,
        stars: metadata?.stars ?? null,
        language: metadata?.language ?? null,
        status,
        isFavorite,
        tagNames: tags,
        note: note.trim() || undefined,
      };

      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save item");
      }

      if (onItemSaved) {
        onItemSaved(data.item);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Failed to save item");
      setSaving(false);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const clean = tagInput.trim().replace(/^#/, "");
      if (clean && !tags.includes(clean)) {
        setTags([...tags, clean]);
        setTagInput("");
      }
    }
  };

  const removeTag = (t: string) => {
    setTags(tags.filter((item) => item !== t));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[var(--scrim)] backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick save a link"
        className="animate-dialog relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card border-2 border-border bg-surface p-5 shadow-brutal-lg sm:p-6"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            handleSave();
          }
          if (e.key === "Escape") {
            onClose();
          }
        }}
      >
        {/* Header */}
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile border-2 border-border bg-accent text-[#111] shadow-brutal-xs">
              <Sparkles className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                Save It For Later
              </h3>
              <p className="text-xs font-medium text-muted">Paste any link from the internet</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick save dialog"
            className="icon-btn h-9 w-9"
          >
            <X className="h-4 w-4" strokeWidth={3} />
          </button>
        </div>

        {/* URL Input Form */}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="quick-save-url"
              className="text-[11px] font-extrabold uppercase tracking-wider text-muted"
            >
              URL
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted">
                <LinkIcon className="h-4 w-4" />
              </div>
              <input
                ref={inputRef}
                id="quick-save-url"
                type="text"
                placeholder="https://github.com/..., https://youtube.com/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text");
                  setUrl(pasted);
                  handleFetchMetadata(pasted);
                }}
                onBlur={() => {
                  if (url && !metadata && !loading) {
                    handleFetchMetadata();
                  }
                }}
                className="field !py-2.5 !pl-9 !pr-24"
                required
              />
              <div className="absolute inset-y-0 right-1.5 flex items-center">
                <button
                  type="button"
                  onClick={() => handleFetchMetadata()}
                  disabled={loading || !url.trim()}
                  className="btn-secondary h-8 !gap-1.5 !px-2.5 !text-[11px] !shadow-none"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Fetching</span>
                    </>
                  ) : (
                    <span>Fetch</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-control border-2 border-border bg-red/15 px-3 py-2 text-xs font-bold text-ink"
            >
              {error}
            </div>
          )}

          {/* Live Preview Card */}
          {(metadata || title) && (
            <div className="flex gap-3 rounded-control border-2 border-border bg-bg p-3 shadow-brutal-xs">
              {metadata?.thumbnailUrl && (
                <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-[8px] border-2 border-border bg-surface-2">
                  <RemoteImage
                    src={metadata.thumbnailUrl}
                    alt=""
                    fill
                    sizes="80px"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-bold text-muted">
                  <span className="capitalize">{metadata?.type || "link"}</span>
                  <span aria-hidden="true">•</span>
                  <span className="truncate">{metadata?.domain || (url ? url.replace(/^https?:\/\//, "").split("/")[0] : "")}</span>
                </div>
                <h4 className="truncate text-xs font-extrabold text-ink">
                  {title || metadata?.title || "Untitled"}
                </h4>
                {description && (
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{description}</p>
                )}
              </div>
            </div>
          )}

          {/* Editable Details if needed */}
          <div className="space-y-3 pt-1">
            <div>
              <label
                htmlFor="quick-save-title"
                className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted"
              >
                Title
              </label>
              <input
                id="quick-save-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                className="field !py-2 !text-xs"
              />
            </div>

            {/* Tags Input */}
            <div>
              <label
                htmlFor="quick-save-tags"
                className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted"
              >
                Tags <span className="font-semibold normal-case tracking-normal">(press Enter to add)</span>
              </label>
              <div className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-control border-2 border-border bg-surface p-2 focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[var(--focus)]">
                {tags.map((t) => (
                  <TagBadge key={t} name={t} onRemove={() => removeTag(t)} />
                ))}
                <input
                  id="quick-save-tags"
                  type="text"
                  placeholder={tags.length === 0 ? "e.g. react, design, ai" : "add tag..."}
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleAddTag}
                  className="min-w-[100px] flex-1 bg-transparent text-xs font-medium text-ink placeholder:text-muted focus-visible:outline-none"
                />
              </div>
            </div>

            {/* Personal Note */}
            <div>
              <label
                htmlFor="quick-save-note"
                className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted"
              >
                Personal Note <span className="font-semibold normal-case tracking-normal">(optional)</span>
              </label>
              <textarea
                id="quick-save-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Why are you saving this? Key takeaway to remember..."
                className="field resize-none !py-2 !text-xs"
              />
            </div>

            {/* Status Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Status:</span>
                <StatusBadge status={status} onStatusChange={setStatus} />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={isFavorite}
                  onChange={(e) => setIsFavorite(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FFCE2E]"
                />
                <span>Favorite</span>
              </label>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-border pt-4">
            <span className="hidden items-center gap-1 text-[11px] font-semibold text-muted sm:flex">
              <kbd>⌘</kbd> + <kbd>Enter</kbd> to save
            </span>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary h-11 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !url.trim()}
                className="btn-primary h-11 px-4 text-xs"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    <span>Save to Inbox</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
