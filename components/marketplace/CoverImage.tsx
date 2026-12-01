'use client';

// A grid card's cover: the small thumbnail, or the full photo if the
// thumbnail is missing (photos uploaded before thumbnails, or a thumbnail
// upload that failed). See gridCover in lib/marketplace/photos.ts.

export function CoverImage({ src, fallback, alt }: { src: string; fallback: string; alt: string }) {
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={(e) => {
        if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
      }}
    />
  );
}
