"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * C1-08: on phones, the pinned Create a free Solvo account button shows only while
 * none of the page's own call-to-action rows (hero, Solvo Plus, closing block)
 * is on screen, so two filled buttons never compete. Hidden on wider screens by CSS.
 */
export default function LandingStickyCta({ watch }: { watch: string[] }) {
  const [shown, setShown] = useState(false);
  const key = watch.join(",");
  useEffect(() => {
    const targets = key.split(",").map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    if (!targets.length || !("IntersectionObserver" in window)) {
      setShown(true);
      return;
    }
    const visible = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      }
      setShown(visible.size === 0);
    });
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [key]);
  return (
    <div className={`lp-sticky${shown ? "" : " is-hidden"}`} aria-hidden={!shown}>
      <Link className="btn btn-primary" href="/signup" tabIndex={shown ? undefined : -1}>
        Create a free Solvo account
      </Link>
    </div>
  );
}
