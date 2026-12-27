import MediaViewer from "@/components/MediaViewer";
import MenuCloser from "@/components/MenuCloser";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import "./globals.css";
import Logo from "@/components/Logo";
import { currentUser } from "@/lib/auth";
import { db, setting } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { isOffice, isOwner, isStaff } from "@/lib/authz";
import { onClientSide, roleWord, staffHome } from "@/lib/side";
import { unreadCount } from "@/lib/notify";

// The fonts live in the repo (src/app/fonts), so building never needs Google Fonts.
const plexSans = localFont({
  src: [
    { path: "./fonts/plex-sans-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/plex-sans-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = localFont({
  src: [{ path: "./fonts/plex-mono-400.woff2", weight: "400", style: "normal" }],
  variable: "--font-plex-mono",
  display: "swap",
});

/**
 * Every page is personalised (the header reflects who is signed in) and reads
 * settings from D1, so none of them may be prerendered. Without this, `next
 * build` tries to render /login and friends at build time and fails with
 * "D1_ERROR: no such table: settings" against an empty local database.
 */
export const dynamic = "force-dynamic";

/** "+351968674043" -> "+351 968 674 043"; anything else is shown as stored. */

export const metadata: Metadata = {
  title: "Solvo Home Services",
  description:
    "Home maintenance, engineered. Membership home maintenance in Ericeira.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser();
  const unread = user ? await unreadCount(user.id) : 0;
  // C21-01: the Resources link shows only once something is published.
  const hasResources = !!(await (await db())
    .prepare("SELECT 1 AS x FROM resources WHERE published = 1 AND media_id IS NOT NULL LIMIT 1")
    .first<{ x: number }>());
  const staff = isStaff(user);
  const staffSide = !!user && staff && !(await onClientSide(user));
  // C1-07: the town under the wordmark comes from the base location setting.
  const place = await setting<string>("service_base", "");
  const contactPhone = await setting<string>("contact_phone", "");
  const contactEmail = await setting<string>("contact_email", "");
  // C1-06: WhatsApp belongs in the footer. The setting has existed since the
  // first migration and nothing read it, so the link never appeared.
  const whatsapp = await setting<string>("whatsapp_number", "");
  // C1-06: Instagram link with its icon, beside the other contacts.
  const instagram = await setting<string>("instagram_url", "");
  const instagramHref = /^https:\/\/(www\.)?instagram\.com\//.test(instagram) ? instagram : "";
  const instagramHandle = instagramHref.split("instagram.com/")[1]?.split(/[/?#]/)[0] ?? "";
  const whatsappHref = whatsapp
    ? `https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}`
    : "";

  const owner = isOwner(user);
  // Who is signed in, the staff side switch and Sign out: top right on wider screens,
  // at the top and bottom of the Menu on a phone.
  const whoami = user ? (
    <span className="whoami">
      {/* B-26: name, with the role beneath it for staff. */}
      Signed in as {user.name || user.email}
      {staff && <span className="whoami-role">{roleWord(user)}{staffSide ? "" : " · your client side"}</span>}
    </span>
  ) : null;
  const accountButtons = user ? (
    <>
      {/* B-27: staff switch between the admin side and their own client side. */}
      {staff && (
        <form action="/api/side" method="post">
          <input type="hidden" name="to" value={staffSide ? "client" : "staff"} />
          <button className="btn btn-secondary" type="submit">
            {staffSide ? "Switch to my home" : isOffice(user) ? "Switch to admin" : "Switch to my work"}
          </button>
        </form>
      )}
      <form action="/api/auth/logout" method="post">
        <button className="btn btn-secondary" type="submit">
          Sign out
        </button>
      </form>
    </>
  ) : null;
  // A1-06: every office page from every page, in one row (the separate admin bar is gone).
  const pageLinks = user ? (
    staffSide ? (
      isOffice(user) ? (
        <>
          <Link href="/admin">Overview</Link>
          <Link href="/admin/requests">Requests</Link>
          <Link href="/admin/calendar">Calendar</Link>
          <Link href="/admin/jobs">Jobs</Link>
          <Link href="/admin/users">People</Link>
          <Link href="/admin/enquiries">Enquiries</Link>
          <Link href="/admin/services">Services</Link>
          <Link href="/admin/resources">Resources</Link>
          {owner && <Link href="/admin/settings">Settings</Link>}
          <Link href="/notifications">Notifications{unread ? ` (${unread})` : ""}</Link>
        </>
      ) : (
        <>
          <Link href={staffHome(user)}>Today</Link>
          <Link href="/notifications">Notifications{unread ? ` (${unread})` : ""}</Link>
        </>
      )
    ) : (
      <>
        <Link href="/dashboard">Dashboard</Link>
        <Link href="/jobs">My jobs</Link>
        <Link href="/house">My house</Link>
        <Link href="/services">Services</Link>
        {hasResources && <Link href="/resources">Resources</Link>}
        <Link href="/account">Account and settings</Link>
        <Link href="/notifications">Notifications{unread ? ` (${unread})` : ""}</Link>
      </>
    )
  ) : (
    <>
      <Link href="/about">About and rates</Link>
      <Link href="/services">Services</Link>
      {hasResources && <Link href="/resources">Resources</Link>}
      {/* C1-02: one name per destination, the same words as the landing page buttons. */}
      <Link href="/enquire">Tell me what needs doing</Link>
      <Link href="/login">Sign in</Link>
      <Link href="/signup">Create account</Link>
    </>
  );
  return (
    <html lang="en-GB" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className={`site-header${user ? " signed-in" : ""}`}>
          <div className="wrap">
            <Logo href={user ? (staffSide ? staffHome(user) : "/dashboard") : "/"} place={place} />
            {/* F5, A3: the full menu on wider screens; on a phone, one Menu button holding the same links
                (and, for the office, the admin pages, so the admin bar can hide). No JavaScript needed. */}
            {user ? (
              <div className="header-side">
                <div className="account-bar">
                  {whoami}
                  {accountButtons}
                </div>
                <nav className="nav nav-wide" aria-label="Main">
                  {pageLinks}
                </nav>
              </div>
            ) : (
              <nav className="nav nav-wide" aria-label="Main">
                {pageLinks}
              </nav>
            )}
            {/* C1-02: signed-out phones get the same single Menu button. */}
            <details className="nav-menu">
              <summary className="btn btn-secondary">
                Menu{unread ? ` (${unread})` : ""}
              </summary>
              <nav className="nav nav-stack" aria-label="Main">
                {whoami}
                {pageLinks}
                {accountButtons}
              </nav>
            </details>
            <Suspense fallback={null}>
              <MenuCloser />
            </Suspense>
          </div>
        </header>
        <main id="main">
          <div className="wrap">{children}</div>
        </main>
        <footer className="site-footer">
          <div className="wrap">
            <p>
              Solvo Home Services, Ericeira. Home maintenance, engineered.
            </p>
            <p>
              {contactPhone && (
                <>
                  <a href={`tel:${contactPhone.replace(/\s+/g, "")}`}>
                    {formatPhone(contactPhone)}
                  </a>
                  {"\u00a0· "}
                </>
              )}
              {contactEmail && (
                <>
                  <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
                  {"\u00a0· "}
                </>
              )}
              {whatsappHref && (
                <>
                  <a href={whatsappHref} rel="noopener noreferrer" target="_blank">
                    WhatsApp
                  </a>
                  {"\u00a0· "}
                </>
              )}
              {instagramHref && (
                <>
                  <a href={instagramHref} rel="noopener noreferrer" target="_blank" className="footer-insta">
                    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="3" width="18" height="18" rx="5" />
                      <circle cx="12" cy="12" r="4" />
                      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" stroke="none" />
                    </svg>
                    @{instagramHandle}
                  </a>
                  {"\u00a0· "}
                </>
              )}
              <Link href="/enquire">Contact us</Link>
              {"\u00a0· "}
              <Link href="/privacy">Privacy</Link>
              {"\u00a0· "}
              <Link href="/terms">Terms</Link>
            </p>
          </div>
        </footer>
        <MediaViewer />
      </body>
    </html>
  );
}
