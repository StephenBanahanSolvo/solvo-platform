"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** Closes the phone Menu (a <details>) after a link in it opens a new page. */
export default function MenuCloser() {
  const path = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    document.querySelectorAll<HTMLDetailsElement>("details.nav-menu[open]").forEach((d) => (d.open = false));
  }, [path, search]);
  return null;
}
