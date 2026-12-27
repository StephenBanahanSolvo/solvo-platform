"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Item = { src: string; kind: "photo" | "video"; alt: string; caption: string };

/**
 * X-16: one viewer for the whole app. Mounted once in the root layout, it
 * watches for taps on any photo or video served from /m/ inside a media tile
 * and opens it large over the page (not full screen), with ‹ › arrows or a
 * swipe through the other items in the same set. Pages stay server-rendered:
 * they only need their tiles inside `.media-tile`, `.media-item` or an
 * element marked `data-viewer`.
 */
export default function MediaViewer() {
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(-1);
  const touchX = useRef<number | null>(null);
  const open = index >= 0 && index < items.length;

  const close = useCallback(() => setIndex(-1), []);
  const step = useCallback((d: number) => setIndex((i) => (items.length ? (i + d + items.length) % items.length : -1)), [items.length]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || (t.tagName !== "IMG" && t.tagName !== "VIDEO")) return;
      const el = t as HTMLImageElement | HTMLVideoElement;
      const src = el.getAttribute("src") ?? "";
      if (!src.startsWith("/m/")) return;
      const tile = el.closest(".media-tile, .media-item, [data-viewer]");
      if (!tile || el.closest("[data-no-viewer]")) return;
      e.preventDefault();
      const set = tile.closest(".media-grid, .grid, [data-viewer-set]") ?? tile.parentElement ?? document.body;
      const els = Array.from(set.querySelectorAll<HTMLImageElement | HTMLVideoElement>("img[src^='/m/'], video[src^='/m/']")).filter((x) =>
        x.closest(".media-tile, .media-item, [data-viewer]"),
      );
      const list: Item[] = els.map((x) => {
        const fig = x.closest("figure, li, .media-item, [data-viewer]");
        const cap = fig?.querySelector("figcaption")?.cloneNode(true) as HTMLElement | undefined;
        cap?.querySelectorAll("form, button, label, a").forEach((n) => n.remove());
        return {
          src: x.getAttribute("src")!,
          kind: x.tagName === "VIDEO" ? "video" : "photo",
          alt: x.getAttribute("alt") ?? "",
          caption: (cap?.textContent ?? "").replace(/\s+/g, " ").trim(),
        };
      });
      setItems(list);
      setIndex(Math.max(0, els.indexOf(el)));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close, step]);

  if (!open) return null;
  const it = items[index];
  return (
    <div
      className="viewer"
      role="dialog"
      aria-modal="true"
      aria-label={it.kind === "video" ? "Video" : "Photo"}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <button className="viewer-close" type="button" onClick={close} aria-label="Close">
        ✕
      </button>
      {items.length > 1 && (
        <>
          <button className="viewer-nav viewer-prev" type="button" onClick={() => step(-1)} aria-label="Previous">
            ‹
          </button>
          <button className="viewer-nav viewer-next" type="button" onClick={() => step(1)} aria-label="Next">
            ›
          </button>
        </>
      )}
      <figure className="viewer-body" onClick={(e) => e.target === e.currentTarget && close()}>
        {it.kind === "photo" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={it.src} src={it.src} alt={it.alt} />
        ) : (
          <video key={it.src} src={it.src} controls autoPlay playsInline />
        )}
        {(it.caption || items.length > 1) && (
          <figcaption>
            {it.caption}
            {items.length > 1 && (
              <span className="viewer-count">
                {it.caption ? " · " : ""}
                {index + 1} of {items.length}
              </span>
            )}
          </figcaption>
        )}
      </figure>
    </div>
  );
}
