"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";

export function ProgressiveImage({
  src,
  alt,
  className = "",
  width,
  height,
  loading,
}: {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  loading?: "lazy" | "eager";
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  const isLoaded = loadedSrc === src;

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      onLoad={() => setLoadedSrc(src)}
      data-loaded={isLoaded ? "true" : "false"}
      className={`progressive-img ${className}`}
    />
  );
}
