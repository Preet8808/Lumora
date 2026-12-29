"use client";

import React, { useState } from "react";
import Link from "next/link";
import { TagWithCount } from "@/lib/services/tags.service";
import { Tag as TagIcon, Plus, Edit2, Trash2, Check, X, Search } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { tagAccent } from "@/lib/design";

interface TagsClientProps {
  initialTags: TagWithCount[];
}

export function TagsClient({ initialTags }: TagsClientProps) {
  const [tags, setTags] = useState<TagWithCount[]>(initialTags);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;

    try {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTagName.trim() }),
      });

      if (res.ok) {
        const data = await res.json();
        // Tag creation is idempotent (case-insensitive per user): only add the
        // tag to local state when it is not already listed.
        setTags((prev) =>
          prev.some((t) => t.id === data.tag.id) ? prev : [...prev, { ...data.tag, itemCount: 0 }]
        );
        setNewTagName("");
        setIsCreating(false);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRename = async (id: string) => {
    if (!editingName.trim()) return;
    try {
      const res = await fetch(`/api/tags/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editingName.trim() }),
      });

      if (res.ok) {
        setTags(tags.map((t) => (t.id === id ? { ...t, name: editingName.trim() } : t)));
        setEditingId(null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this tag?")) return;
    try {
      await fetch(`/api/tags/${id}`, { method: "DELETE" });
      setTags(tags.filter((t) => t.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const filteredTags = tags.filter((t) =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tags"
        subtitle="Labels to cross-reference items across categories"
        icon="tag"
        tile="bg-pink"
        count={tags.length}
        actions={
          <button
            type="button"
            onClick={() => setIsCreating(!isCreating)}
            aria-expanded={isCreating}
            className="btn-primary h-10 px-4 text-xs"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            <span>New Tag</span>
          </button>
        }
      />

      {/* Filter and Create form */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={2.75}
          />
          <input
            type="text"
            placeholder="Search tags..."
            aria-label="Search tags"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="field h-10 pl-9"
          />
        </div>

        {isCreating && (
          <form
            onSubmit={handleCreate}
            className="animate-dialog flex w-full flex-wrap items-center gap-2 sm:w-auto"
          >
            <input
              type="text"
              autoFocus
              aria-label="New tag name"
              placeholder="Tag name (e.g. redis)"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              className="field h-10 min-w-0 flex-1 sm:w-48 sm:flex-none"
            />
            <button type="submit" className="btn-primary h-10 px-4 text-xs">
              Add
            </button>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              aria-label="Cancel new tag"
              title="Cancel"
              className="icon-btn h-10 w-10"
            >
              <X className="h-4 w-4" strokeWidth={3} />
            </button>
          </form>
        )}
      </div>

      {/* Tags Grid */}
      {filteredTags.length === 0 ? (
        <EmptyState
          icon={TagIcon}
          title="No tags found"
          description="Create custom tags to label and quickly filter your saved content."
          actionLabel="Create Tag"
          onAction={() => setIsCreating(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTags.map((tag) => {
            const isEditing = editingId === tag.id;

            return (
              <div
                key={tag.id}
                className="brutal-card group flex items-center justify-between gap-2 p-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-[3px] border border-[#111]"
                    style={{ backgroundColor: tagAccent(tag) }}
                  />
                  {isEditing ? (
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={editingName}
                        aria-label={`Rename ${tag.name}`}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleRename(tag.id);
                          } else if (e.key === "Escape") {
                            setEditingId(null);
                          }
                        }}
                        className="field h-8 min-w-0 flex-1 px-2 py-1 text-xs"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleRename(tag.id)}
                        aria-label="Save tag name"
                        title="Save"
                        className="icon-btn h-8 w-8 rounded-[8px] border border-[#111] bg-accent text-[#111] shadow-none hover:bg-accent"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        title="Cancel"
                        className="icon-btn h-8 w-8 rounded-[8px] shadow-none"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={3} />
                      </button>
                    </div>
                  ) : (
                    <Link
                      href={`/inbox?tagId=${tag.id}`}
                      className="block min-w-0 truncate rounded-[6px] px-1 py-0.5 text-sm font-extrabold tracking-tight text-ink underline-offset-2 hover:underline"
                    >
                      #{tag.name}
                    </Link>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="whitespace-nowrap rounded-badge border-2 border-border bg-surface px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-muted">
                    {tag.itemCount} {tag.itemCount === 1 ? "item" : "items"}
                  </span>

                  {!isEditing && (
                    <div className="flex items-center gap-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(tag.id);
                          setEditingName(tag.name);
                        }}
                        aria-label={`Rename ${tag.name}`}
                        title="Rename"
                        className="icon-btn h-8 w-8 rounded-[8px] shadow-none"
                      >
                        <Edit2 className="h-3.5 w-3.5" strokeWidth={2.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(tag.id)}
                        aria-label={`Delete ${tag.name}`}
                        title="Delete"
                        className="icon-btn h-8 w-8 rounded-[8px] shadow-none hover:border-danger hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={2.75} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
