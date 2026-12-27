import { test, expect } from "@playwright/test";
import { count } from "./helpers";

/**
 * Signed-in admin checks. READ-ONLY, same reason as public.api.spec.ts.
 *
 * Skipped unless E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD are set, so the suite
 * still runs with nothing configured. Logging in creates a real session row;
 * the session is signed out again at the end.
 */

const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.skip(
  !email || !password,
  "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run the admin checks.",
);

test.describe.configure({ mode: "serial" });

test.describe("admin", () => {
  test("signs in, and the admin pages render what they claim", async ({
    request,
  }) => {
    const login = await request.post("/api/auth/login", {
      form: { email: email!, password: password! },
      maxRedirects: 0,
    });
    expect(login.status()).toBe(303);
    expect(login.headers()["set-cookie"] ?? "").toContain("solvo_session=");
    expect(login.headers()["location"]).not.toContain("error=");

    // The request context keeps the cookie from here on.
    const people = await request.get("/admin/users");
    expect(people.status()).toBe(200);
    const html = await people.text();
    expect(html).toContain("<h1>People</h1>");

    // Every row must be a link to a record: a dead list was the bug.
    const links = html.match(/href="\/admin\/users\/[A-Z0-9]{26}"/g) ?? [];
    expect(links.length, "people list should link to records").toBeGreaterThan(0);

    // The filters must actually filter.
    for (const role of ["clients", "staff"]) {
      const res = await request.get(`/admin/users?role=${role}`);
      expect(res.status()).toBe(200);
      expect(await res.text()).toContain(`aria-current="page"`);
    }

    await request.post("/api/auth/logout", { maxRedirects: 0 });
  });

  test("a house profile opened from admin is read-only", async ({ request }) => {
    await request.post("/api/auth/login", {
      form: { email: email!, password: password! },
      maxRedirects: 0,
    });

    const list = await (await request.get("/admin/users")).text();
    const id = list.match(/href="\/admin\/users\/([A-Z0-9]{26})\/house"/)?.[1];
    test.skip(!id, "No account in the list has a house profile yet.");

    const html = await (await request.get(`/admin/users/${id}/house`)).text();

    // The ONE form allowed is the header's sign-out. Anything else means the
    // read-only view has grown a way to edit somebody else's house.
    expect(count(html, "form"), "forms on a read-only page").toBe(1);
    expect(count(html, "input"), "inputs on a read-only page").toBe(0);
    expect(count(html, "textarea")).toBe(0);
    expect(count(html, "select")).toBe(0);
    expect(html).not.toMatch(/type="file"/);

    await request.post("/api/auth/logout", { maxRedirects: 0 });
  });

  test("the storage figure counts house media only", async ({ request }) => {
    // Regression guard for 2026-10-07: thread attachments were charged to the
    // homeowner's photo allowance, so a profile with no photos reported
    // 194 KB used.
    await request.post("/api/auth/login", {
      form: { email: email!, password: password! },
      maxRedirects: 0,
    });

    const list = await (await request.get("/admin/users")).text();
    const id = list.match(/href="\/admin\/users\/([A-Z0-9]{26})\/house"/)?.[1];
    test.skip(!id, "No account in the list has a house profile yet.");

    const html = await (await request.get(`/admin/users/${id}/house`)).text();
    const used = html.match(/([\d.]+ (?:bytes|KB|MB|GB)) of their/)?.[1];
    const hasImages = /<img\b/.test(html);
    if (used && !hasImages) {
      expect(
        used,
        "no photos on the page, so nothing should be counted as used",
      ).toMatch(/^0 /);
    }

    await request.post("/api/auth/logout", { maxRedirects: 0 });
  });
});
