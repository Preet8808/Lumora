"use client";

import React, { useState } from "react";
import { CollectionWithCount } from "@/lib/services/collections.service";
import { Folder, Plus } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { CollectionFolderCard } from "@/components/ui/CollectionFolderCard";

interface CollectionsClientProps {
  initialCollections: CollectionWithCount[];
}

export function CollectionsClient({ initialCollections }: CollectionsClientProps) {
  const [collections, setCollections] = useState<CollectionWithCount[]>(initialCollections);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim() }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setCollections([...collections, { ...data.collection, itemCount: 0, newCount: 0 }]);
        setName("");
        setDescription("");
        setIsCreating(false);
      } else {
        setCreateError(typeof data.error === "string" ? data.error : "Failed to create collection");
      }
    } catch (e) {
      console.error(e);
      setCreateError("Failed to create collection");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this collection?")) return;

    try {
      await fetch(`/api/collections/${id}`, { method: "DELETE" });
      setCollections(collections.filter((c) => c.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections"
        subtitle="Curate and group your knowledge by topic"
        icon="folder"
        tile="bg-orange"
        count={collections.length}
        actions={
          <button
            type="button"
            onClick={() => setIsCreating(!isCreating)}
            aria-expanded={isCreating}
            className="btn-primary h-10 px-4 text-xs"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            <span>New Collection</span>
          </button>
        }
      />

      {/* New Collection Form */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="brutal-card animate-dialog max-w-xl space-y-4 p-4 sm:p-5"
        >
          <h2 className="text-base font-extrabold tracking-tight text-ink">Create Collection</h2>
          <div className="space-y-1.5">
            <label htmlFor="collection-name" className="block text-xs font-extrabold text-ink">
              Name
            </label>
            <input
              id="collection-name"
              name="name"
              type="text"
              required
              placeholder="e.g. Distributed Systems, Design Systems"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="field"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-description"
              className="block text-xs font-extrabold text-ink"
            >
              Description (optional)
            </label>
            <input
              id="collection-description"
              name="description"
              type="text"
              placeholder="Brief summary of what this collection contains"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="field"
            />
          </div>

          {createError && (
            <p
              className="rounded-control border-2 border-danger bg-danger/10 px-3 py-2 text-xs font-bold text-danger"
              role="alert"
            >
              {createError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="btn-secondary h-10 px-4 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary h-10 px-4 text-xs">
              {saving ? "Creating..." : "Create Collection"}
            </button>
          </div>
        </form>
      )}

      {/* Collection Cards Grid */}
      {collections.length === 0 ? (
        <EmptyState
          icon={Folder}
          title="No collections yet"
          description="Group your saved items into dedicated themes and learning tracks."
          actionLabel="Create Collection"
          onAction={() => setIsCreating(true)}
        />
      ) : (
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 sm:gap-x-4 md:grid-cols-3 xl:grid-cols-4">
          {collections.map((col) => (
            <CollectionFolderCard
              key={col.id}
              collection={col}
              onDelete={() => handleDelete(col.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
