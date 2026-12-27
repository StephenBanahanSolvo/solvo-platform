/**
 * Thin line icons (brand guidelines, "Graphics"; DESIGN.md): drawn in the
 * current text colour, so they are navy on cream and cream on navy, and the
 * same on every phone, unlike emoji.
 */
const PATHS: Record<string, string> = {
  camera: "M4 8h3l2-3h6l2 3h3v11H4z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  video: "M3 7h12v10H3z M15 10l6-3v10l-6-3",
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15.5 9.5a1.5 1.5 0 1 0 0-.01",
};

export default function LineIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="line-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
