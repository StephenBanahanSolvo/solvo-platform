import type { ReactNode } from "react";

/**
 * X-21: a card that folds away. The heading stays visible, with a navy arrow
 * that points down when closed and up when open. Plain <details>, so it works
 * with no JavaScript and the browser handles the keyboard and screen readers.
 * Never use it for alerts, money owed, a proposal waiting or the next action.
 */
export default function Fold({
  title,
  count,
  open = false,
  id,
  level = 2,
  className = "",
  children,
}: {
  title: ReactNode;
  count?: number | string | null;
  open?: boolean;
  id?: string;
  level?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const H = level === 3 ? "h3" : "h2";
  return (
    <details className={`card fold ${className}`.trim()} open={open} id={id}>
      <summary>
        <H>
          {title}
          {count !== undefined && count !== null && count !== "" && <span className="fold-count"> ({count})</span>}
        </H>
        <span className="fold-arrow" aria-hidden="true" />
      </summary>
      <div className="stack fold-body">{children}</div>
    </details>
  );
}
