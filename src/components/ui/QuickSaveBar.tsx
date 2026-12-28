"use client";

import React, { useRef, useState } from "react";
import { Clipboard, Loader2, Plus } from "lucide-react";
import { useQuickSave } from "@/components/layout/quick-save-context";
import type { ExtractedMetadata } from "@/lib/metadata/extractor";
import { cn } from "@/lib/utils";

interface QuickSaveBarProps {
  className?: string;
}

/**
 * Dashboard quick-save row from the reference photo: `#` prefix input with an
 * inline paste button and a yellow `+` button. Submitting a link fetches
 * metadata and opens the full Quick Save dialog prefilled; submitting an empty
 * input opens the blank dialog.
 */
export function QuickSaveBar({ className }: QuickSaveBarProps) {
  const { openQuickSave } = useQuickSave();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrl(text.trim());
        setError(null);
      }
    } catch {
      // Clipboard permission denied: just focus the input for a manual paste.
    }
    inputRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    if (!raw) {
      setError(null);
      openQuickSave();
      return;
    }

    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(normalized);
      if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
        throw new Error("invalid host");
      }
    } catch {
      setError("Enter a valid link, e.g. github.com/vercel/next.js");
      return;
    }

    setLoading(true);
    setError(null);

    let metadata: ExtractedMetadata | null = null;
    try {
      const res = await fetch("/api/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: normalized }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.metadata) {
        metadata = data.metadata as ExtractedMetadata;
      }
    } catch {
      // Still open the dialog with the URL prefilled so the user can retry/edit.
    } finally {
      setLoading(false);
    }

    setUrl("");
    openQuickSave({ url: normalized, metadata });
  };

  return (
    <form onSubmit={handleSubmit} className={cn("w-full", className)} aria-label="Quick save a link">
      <div className="flex items-stretch gap-2.5 sm:gap-3">
        <div className="focus-ring-group flex h-12 min-w-0 flex-1 items-center rounded-control border-2 border-border bg-surface shadow-brutal-sm sm:h-[52px]">
          <span
            aria-hidden="true"
            className="select-none pl-3.5 pr-2 text-lg font-extrabold leading-none text-muted"
          >
            #
          </span>
          <input
            ref={inputRef}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste link to quick save..."
            aria-label="Paste a link to quick save"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            className="h-full min-w-0 flex-1 bg-transparent pr-2 text-sm font-medium text-ink placeholder:text-muted focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={handlePaste}
            aria-label="Paste link from clipboard"
            title="Paste from clipboard"
            className="mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-tile text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Clipboard className="h-[18px] w-[18px]" strokeWidth={2.25} />
          </button>
        </div>
        <button
          type="submit"
          disabled={loading}
          aria-label={loading ? "Fetching link details" : "Quick save link"}
          className="btn-primary h-12 w-12 shrink-0 !px-0 !py-0 sm:h-[52px] sm:w-[52px]"
        >
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={3} />
          ) : (
            <Plus className="h-6 w-6" strokeWidth={3} />
          )}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-bold text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
