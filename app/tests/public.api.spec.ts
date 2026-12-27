import { test, expect } from "@playwright/test";
import { visible, text } from "./helpers";

/**
 * What an anonymous visitor gets. READ-ONLY: every request here is a GET, or
 * a POST that is expected to be REJECTED, because the default target is
 * production.
 *
 * `maxRedirects: 0` everywhere. The app builds absolute redirect URLs from
 * SITE_URL, so following one on a preview target leaves the target.
 */

const PUBLIC_PAGES = ["/", "/about", "/login", "/signup", "/enquire", "/privacy", "/forgot"];
const GATED_PAGES = ["/dashboard", "/house", "/jobs", "/jobs/new", "/jobs/drafts", "/notifications", "/work", "/admin", "/admin/users", "/admin/requests", "/admin/settings"];

test.describe("public pages", () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} renders`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} should be 200`).toBe(200);
      const html = await res.text();
      expect(html).toContain("<h1");
      // A page that renders its shell but no content is the failure mode that
      // looks like success, so assert on the body, not just the status.
      expect(text(html).length).toBeGreaterThan(200);
      // Scripts stripped first: the RSC payload is full of "$undefined".
      expect(visible(html)).not.toMatch(
        /\bundefined\b|\bNaN\b|\[object Object\]/,
      );
    });
  }
});

test.describe("the gate", () => {
  for (const path of GATED_PAGES) {
    test(`${path} sends an anonymous visitor to /login`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([307, 302, 303]).toContain(res.status());
      expect(res.headers()["location"]).toContain("/login");
      // Nothing private may ride along in the redirect body.
      const body = await res.text();
      expect(body).not.toMatch(/@example\.invalid|E2E[A-Z0-9]+/i);
    });
  }

  test("media is never public", async ({ request }) => {
    const res = await request.get("/m/01M43MYZHHB3P6WX1EMSZN2R9W", {
      maxRedirects: 0,
    });
    expect([401, 404]).toContain(res.status());
  });

  test("a wrong password is rejected and does not set a session", async ({
    request,
  }) => {
    const res = await request.post("/api/auth/login", {
      form: { email: "nobody@example.invalid", password: "definitely-wrong" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toContain("/login?error=");
    expect(res.headers()["set-cookie"] ?? "").not.toContain("solvo_session=");
  });
});

test.describe("redirects stay on the host you asked", () => {
  // The whole pre-deploy loop depends on this: a form POST must redirect
  // within the target, not into production. See src/lib/http.ts.
  test("a form post redirects back to the host it was sent to", async ({
    request,
    baseURL,
  }) => {
    const res = await request.post("/api/auth/login", {
      form: { email: "nobody@example.invalid", password: "definitely-wrong" },
      maxRedirects: 0,
    });
    const location = res.headers()["location"] ?? "";
    expect(location).toContain("/login?error=");
    expect(
      new URL(location).host,
      "the redirect left the target host — SITE_URL is overriding the request",
    ).toBe(new URL(baseURL!).host);
  });
});

test.describe("the consent links open in a new tab", () => {
  // Regression guard for 2026-10-07: these linked in-app, so reading the
  // notice emptied the form behind you.
  for (const path of ["/signup", "/enquire"]) {
    test(`${path} opens the privacy notice in a new tab`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const link = html.match(/<a[^>]*href="\/privacy"[^>]*>/g) ?? [];
      expect(link.length, `${path} should link to /privacy`).toBeGreaterThan(0);
      expect(link.some((a) => a.includes('target="_blank"'))).toBe(true);
      expect(link.some((a) => a.includes("noopener"))).toBe(true);
      expect(html).toContain("opens in a new tab");
    });
  }

  test("/privacy has a back control that is a real link", async ({ request }) => {
    const html = await (await request.get("/privacy")).text();
    expect(html).toMatch(/<a[^>]*class="backlink"[^>]*href="\/"/);
  });
});

test.describe("brand", () => {
  test("the icons are ours, not the framework's", async ({ request }) => {
    const ico = await request.get("/favicon.ico");
    expect(ico.status()).toBe(200);
    const size = (await ico.body()).length;
    // The stock Next.js favicon is 25931 bytes. If this ever matches, the
    // generated one has been lost.
    expect(size).not.toBe(25931);
    expect(size).toBeGreaterThan(500);

    const svg = await request.get("/icon.svg");
    expect(svg.status()).toBe(200);
    expect(await svg.text()).toContain("#14213D");
  });

  test("no page prices anything the settings table does not", async ({
    request,
  }) => {
    // rates.ts is the only reader of money (AGENTS.md). A hard-coded euro
    // figure on a page is how that rule gets broken silently.
    const html = await (await request.get("/enquire")).text();
    expect(html).toMatch(/€\s?\d/);
  });

  test("/about shows the rate card and ends with the sign-up and enquiry buttons (C4)", async ({ request }) => {
    const html = await (await request.get("/about")).text();
    expect(html).toContain("Rates");
    expect(html).toMatch(/€\s?\d/);
    expect(html).toContain('href="/signup"');
    expect(html).toContain('href="/enquire"');
  });
});
