"use client";

import { createContext, useContext } from "react";
import type { ExtractedMetadata } from "@/lib/metadata/extractor";

export interface QuickSaveSeed {
  url: string;
  metadata?: ExtractedMetadata | null;
}

export interface QuickSaveContextValue {
  openQuickSave: (seed?: QuickSaveSeed) => void;
}

const noop = () => {};

export const QuickSaveContext = createContext<QuickSaveContextValue>({ openQuickSave: noop });

/** Opens the global Quick Save dialog, optionally prefilled from the dashboard bar. */
export function useQuickSave(): QuickSaveContextValue {
  return useContext(QuickSaveContext);
}
