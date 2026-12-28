"use client";

import Image from "next/image";
import React, { useState } from "react";
import { isOptimizableImageUrl } from "@/lib/images";
import { cn } from "@/lib/utils";

interface RemoteImageProps {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  fill?: boolean;
  width?: number;
  height?: number;
  priority?: boolean;
  fallback?: React.ReactNode;
}

/**
 * Renders allowlisted remote images through next/image and falls back to a
 * plain <img> for other hosts. Any load error swaps in the provided fallback
 * (e.g. the item-type icon) instead of leaving a broken image.
 */
export function RemoteImage({
  src,
  alt,
  className,
  sizes,
  fill = false,
  width = 64,
  height = 64,
  priority = false,
  fallback = null,
}: RemoteImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) {
    return <>{fallback}</>;
  }

  if (isOptimizableImageUrl(src)) {
    if (fill) {
      return (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes ?? "100vw"}
          className={className}
          priority={priority}
          onError={() => setFailedSrc(src)}
        />
      );
    }
    return (
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        className={className}
        priority={priority}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    // Non-allowlisted hosts and local assets cannot use the Next optimizer;
    // keep graceful support and mirror `fill` positioning for layout parity.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={cn(fill && "absolute inset-0 h-full w-full", className)}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
}
