import { marked } from "marked";

/**
 * Markdown for thread messages.
 *
 * Safety model: the source is HTML-escaped BEFORE marked sees it, so raw HTML
 * in a message can never reach the page — it renders as the literal text
 * somebody typed. That is strictly safer than sanitising marked's output, and
 * needs no DOM in the Worker runtime.
 *
 * Posts are admin-only today, but "only trusted people can post" is exactly
 * the assumption that ages badly, and a stored XSS in an admin tool is a
 * session-stealer.
 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only http(s) and mailto survive; javascript: and data: are dropped. */
function safeUrls(html: string): string {
  return html.replace(
    /(href|src)="([^"]*)"/gi,
    (whole, attr: string, url: string) => {
      const trimmed = url.trim().toLowerCase();
      const relative = url.startsWith("/") || url.startsWith("#");
      const ok =
        relative ||
        trimmed.startsWith("http://") ||
        trimmed.startsWith("https://") ||
        trimmed.startsWith("mailto:");
      return ok ? whole : `${attr}="#"`;
    },
  );
}

marked.setOptions({ gfm: true, breaks: true });

export function renderMarkdown(src: string): string {
  const html = marked.parse(escapeHtml(src ?? ""), { async: false }) as string;
  return safeUrls(html);
}

/** First line, flattened — for list previews. */
export function excerpt(src: string, max = 140): string {
  const flat = (src ?? "")
    .replace(/[#>*_`~\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}
