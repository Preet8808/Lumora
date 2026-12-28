"use client";

import React, { useEffect } from "react";
import { X, Keyboard } from "lucide-react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: "⌘K / Ctrl+K", description: "Open global search palette" },
  { key: "N", description: "Quick Save a new URL" },
  { key: "I", description: "Go to Inbox" },
  { key: "F", description: "Go to Favorites" },
  { key: "C", description: "Go to Collections" },
  { key: "A", description: "Go to Archive" },
  { key: "?", description: "Open this keyboard shortcuts modal" },
  { key: "Esc", description: "Close any active modal or palette" },
];

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[var(--scrim)] backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="animate-dialog relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-card border-2 border-border bg-surface p-5 shadow-brutal-lg sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile border-2 border-border bg-accent text-[#111] shadow-brutal-xs">
              <Keyboard className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                Keyboard Shortcuts
              </h3>
              <p className="text-xs font-medium text-muted">Navigate Lumora with your keyboard</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="icon-btn h-9 w-9"
          >
            <X className="h-4 w-4" strokeWidth={3} />
          </button>
        </div>

        <div className="overflow-hidden rounded-control border-2 border-border bg-bg">
          {SHORTCUTS.map((s, idx) => (
            <div
              key={s.key}
              className={
                idx === 0
                  ? "flex items-center justify-between gap-3 px-3 py-2.5"
                  : "flex items-center justify-between gap-3 border-t-2 border-border/10 px-3 py-2.5"
              }
            >
              <span className="text-xs font-bold text-ink">{s.description}</span>
              <kbd>{s.key}</kbd>
            </div>
          ))}
        </div>

        <div className="mt-5 border-t-2 border-border pt-4 text-center">
          <p className="text-xs font-medium text-muted">
            Tip: Press <kbd>?</kbd> at any time to view these shortcuts.
          </p>
        </div>
      </div>
    </div>
  );
}
