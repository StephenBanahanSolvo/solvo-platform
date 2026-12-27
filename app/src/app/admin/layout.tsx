/**
 * A1-06: the office pages are linked from the site header on every page (app/layout.tsx),
 * so the admin side needs no second bar. Pages still guard themselves.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
