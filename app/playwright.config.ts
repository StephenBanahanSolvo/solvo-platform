import { defineConfig } from "@playwright/test";

/**
 * Two tiers, on purpose.
 *
 * `api` needs NO browser and NO listener on this host: it drives the app with
 * Playwright's `request` fixture, which is the only tier that can run here
 * under house rule 2 (nothing listens on the Pi outside Docker). It is the
 * tier that runs before and after every deploy.
 *
 * `browser` is written against the same config and fixtures and needs a
 * Chromium shell plus somewhere to serve the app. See AGENTS.md → "Testing"
 * for the two ways to give it one, both of which need a decision first.
 *
 * E2E_BASE_URL picks the target. It defaults to production, which is why
 * every assertion in the `api` project is READ-ONLY — see tests/README.md.
 */
const baseURL = process.env.E2E_BASE_URL ?? "https://solvohome.com";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 2,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    // Never follow a redirect by default: the app builds ABSOLUTE redirect
    // URLs from SITE_URL, so following one on any non-production target walks
    // straight out of the target and into production. Assert the Location
    // header instead. See AGENTS.md → "The redirect trap".
    extraHTTPHeaders: { "accept-language": "en-GB,en;q=0.9" },
  },
  projects: [
    {
      name: "api",
      testMatch: /.*\.api\.spec\.ts/,
    },
    {
      name: "browser",
      testMatch: /.*\.ui\.spec\.ts/,
      use: { ...require("@playwright/test").devices["Desktop Chrome"] },
    },
  ],
});
