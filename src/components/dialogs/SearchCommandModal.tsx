"use client";

import React, { useCallback, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  MessageSquare,
  BookOpen,
  Globe,
  Star,
  Loader2,
  Filter,
  Play,
} from "lucide-react";
import { YoutubeIcon, GithubIcon } from "@/components/ui/Icons";
import type { SearchResultItem } from "@/lib/services/search.service";
import { cn } from "@/lib/utils";

interface SearchCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Mounts the palette only while open so every open starts from clean state
 * (no state resets in an effect on close).
 */
export function SearchCommandModal(props: SearchCommandModalProps) {
  if (!props.isOpen) return null;
  return <SearchCommandModalContent {...props} />;
}

function TypeTile({ type }: { type: string }) {
  const tile =
    type === "youtube"
      ? "bg-red"
      : type === "github"
        ? "bg-gray"
        : type === "reddit"
          ? "bg-orange"
          : type === "article"
            ? "bg-blue"
            : "bg-yellow";

  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-tile border-2 border-[#111] text-[#111]",
        tile
      )}
    >
      {type === "youtube" ? (
        <YoutubeIcon className="h-4 w-4 text-[#111]" />
      ) : type === "github" ? (
        <GithubIcon className="h-4 w-4 text-[#111]" />
      ) : type === "reddit" ? (
        <MessageSquare className="h-4 w-4 text-[#111]" strokeWidth={2.75} />
      ) : type === "article" ? (
        <BookOpen className="h-4 w-4 text-[#111]" strokeWidth={2.75} />
      ) : (
        <Globe className="h-4 w-4 text-[#111]" strokeWidth={2.75} />
      )}
    </span>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-badge border-2 px-2.5 py-1.5 text-[11px] font-extrabold transition-colors",
        active
          ? "border-border bg-accent text-[#111] shadow-brutal-xs"
          : "border-transparent text-muted hover:border-border hover:bg-bg hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}

function MiniTile({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border border-[#111] text-[#111]",
        className
      )}
    >
      {children}
    </span>
  );
}

function SearchCommandModalContent({ onClose }: SearchCommandModalProps) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  const handleSearch = useCallback(
    async (searchQuery: string, type?: string | null, status?: string | null) => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (type) params.set("type", type);
        if (status) params.set("status", status);

        const res = await fetch(`/api/search?${params.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        // Ignore responses from superseded requests (fast typing / filter changes).
        if (requestId !== requestIdRef.current) return;
        setResults(data.results || []);
        setSelectedIndex(0);
      } catch (err) {
        console.error("Search error:", err);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      handleSearch(query, typeFilter, statusFilter);
    }, 200);
    return () => clearTimeout(timer);
  }, [query, typeFilter, statusFilter, handleSearch]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        results.length > 0 ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[selectedIndex]) {
        router.push(`/item/${results[selectedIndex].id}`);
        onClose();
      }
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 md:pt-24">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[var(--scrim)] backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Palette Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search your library"
        className="animate-dialog relative z-10 flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-card border-2 border-border bg-surface shadow-brutal-lg"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 border-b-2 border-border bg-bg px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-muted" strokeWidth={2.5} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search titles, notes, tags, domains, collections..."
            aria-label="Search your library"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-sm font-medium text-ink placeholder:text-muted focus-visible:outline-none"
          />
          {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted" />}
          <div className="flex shrink-0 items-center gap-1.5">
            <kbd>esc</kbd>
          </div>
        </div>

        {/* Filter Chips Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b-2 border-border bg-surface-2 px-4 py-2.5 text-xs">
          <span className="mr-1 flex shrink-0 items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">
            <Filter className="h-3 w-3" /> Filter:
          </span>

          <FilterChip active={typeFilter === null} onClick={() => setTypeFilter(null)}>
            All
          </FilterChip>

          <FilterChip
            active={typeFilter === "article"}
            onClick={() => setTypeFilter(typeFilter === "article" ? null : "article")}
          >
            <MiniTile className="bg-blue">
              <BookOpen className="h-2.5 w-2.5 text-[#111]" strokeWidth={3} />
            </MiniTile>
            <span>Articles</span>
          </FilterChip>

          <FilterChip
            active={typeFilter === "youtube"}
            onClick={() => setTypeFilter(typeFilter === "youtube" ? null : "youtube")}
          >
            <MiniTile className="bg-red">
              <YoutubeIcon className="h-2.5 w-2.5 text-[#111]" />
            </MiniTile>
            <span>YouTube</span>
          </FilterChip>

          <FilterChip
            active={typeFilter === "github"}
            onClick={() => setTypeFilter(typeFilter === "github" ? null : "github")}
          >
            <MiniTile className="bg-gray">
              <GithubIcon className="h-2.5 w-2.5 text-[#111]" />
            </MiniTile>
            <span>GitHub</span>
          </FilterChip>

          <FilterChip
            active={typeFilter === "reddit"}
            onClick={() => setTypeFilter(typeFilter === "reddit" ? null : "reddit")}
          >
            <MiniTile className="bg-orange">
              <MessageSquare className="h-2.5 w-2.5 text-[#111]" strokeWidth={3} />
            </MiniTile>
            <span>Reddit</span>
          </FilterChip>

          <div className="mx-1 h-4 w-[2px] shrink-0 bg-border/25" />

          <FilterChip
            active={statusFilter === "IN_PROGRESS"}
            onClick={() => setStatusFilter(statusFilter === "IN_PROGRESS" ? null : "IN_PROGRESS")}
          >
            <MiniTile className="bg-success">
              <Play className="h-2.5 w-2.5 text-[#111]" strokeWidth={3} />
            </MiniTile>
            <span>In Progress</span>
          </FilterChip>
        </div>

        {/* Results List */}
        <div className="max-h-[50vh] flex-1 overflow-y-auto p-2">
          {results.length === 0 && !loading ? (
            <div className="p-8 text-center text-sm font-semibold text-muted">
              No results found for &ldquo;{query}&rdquo;
            </div>
          ) : (
            <div className="space-y-1">
              {results.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      router.push(`/item/${item.id}`);
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-control border-2 px-3 py-2.5 transition-colors",
                      isSelected
                        ? "border-border bg-accent text-[#111] shadow-brutal-xs"
                        : "border-transparent text-ink hover:border-border hover:bg-bg"
                    )}
                  >
                    <TypeTile type={item.type} />

                    <div className="min-w-0 flex-1">
                      <div className="mb-0.5 flex items-center gap-2">
                        <span
                          className={cn(
                            "truncate text-[11px] font-bold",
                            isSelected ? "text-[#111]/75" : "text-muted"
                          )}
                        >
                          {item.domain}
                        </span>
                        {item.isFavorite && (
                          <Star
                            className="h-3 w-3 shrink-0 fill-accent text-[#111]"
                            strokeWidth={2.5}
                          />
                        )}
                        <span className="shrink-0 rounded-badge border border-border bg-surface px-1.5 py-0.5 text-[9px] font-extrabold uppercase leading-none text-ink">
                          {item.status.replace(/_/g, " ")}
                        </span>
                      </div>

                      <h4
                        className={cn(
                          "truncate text-xs font-extrabold md:text-sm",
                          isSelected ? "text-[#111]" : "text-ink"
                        )}
                      >
                        {item.title}
                      </h4>

                      {item.matchSnippet && (
                        <p
                          className={cn(
                            "mt-0.5 line-clamp-1 font-mono text-[11px] font-medium",
                            isSelected ? "text-[#111]/80" : "text-muted"
                          )}
                        >
                          {item.matchSnippet}
                        </p>
                      )}

                      {item.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {item.tags.map((tag) => (
                            <span
                              key={tag.id}
                              className="rounded-badge border border-border bg-surface px-1.5 py-0.5 text-[10px] font-bold leading-none text-ink"
                            >
                              #{tag.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isSelected && (
                        <span className="hidden text-[10px] font-extrabold text-[#111] sm:inline">
                          Press Enter ↵
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t-2 border-border bg-bg px-4 py-2.5 text-[11px] font-semibold text-muted">
          <div className="flex items-center gap-3">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> Navigate
            </span>
            <span className="hidden sm:inline">
              <kbd>↵</kbd> Select
            </span>
            <span className="hidden sm:inline">
              <kbd>esc</kbd> Dismiss
            </span>
          </div>
          <span>
            {results.length} {results.length === 1 ? "result" : "results"}
          </span>
        </div>
      </div>
    </div>
  );
}
