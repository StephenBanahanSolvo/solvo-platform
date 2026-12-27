/**
 * Strip everything the user never sees before asserting on a page.
 *
 * Next's RSC payload is a JSON blob inside <script> containing "$undefined"
 * for every absent prop, so a naive search for "undefined" on the raw HTML
 * fires on every single page. Assert on what is rendered, not on the
 * framework's own wire format.
 */
export function visible(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

/** Visible text only — tags removed, entities left alone. */
export function text(html: string): string {
  return visible(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** How many times an element appears in the served markup. */
export function count(html: string, tag: string): number {
  return (html.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length;
}
