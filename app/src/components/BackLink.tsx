"use client";

import { useRouter } from "next/navigation";

/**
 * A back control for pages people reach mid-task, like the privacy notice.
 *
 * It renders as a plain link to `href` — so it is a real, server-rendered
 * link that works without JavaScript — and, when there is browser history to
 * return to, intercepts the click and goes back there instead. A tab opened
 * straight onto /privacy has nothing behind it, and a dead "Back" is worse
 * than none.
 *
 * Note this does NOT restore a half-filled form behind it: the App Router
 * remounts the page and uncontrolled inputs come back empty. That is why the
 * sign-up and enquiry forms link to the notice with target="_blank" rather
 * than navigating away from what you have typed. This is the fallback for
 * everyone who arrived some other way.
 */
export default function BackLink({
  href = "/",
  label = "Back",
}: {
  href?: string;
  label?: string;
}) {
  const router = useRouter();

  return (
    <a
      className="backlink"
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
    >
      <span aria-hidden="true">&larr;</span> {label}
    </a>
  );
}
