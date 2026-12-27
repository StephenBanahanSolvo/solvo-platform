# Testing solvo

Two tiers. **Tier 1 is the one that runs**, and it is deliberately the one
that needs neither a browser nor a listening port on this Pi.

```bash
./bin/e2e                                   # against production, read-only
./bin/e2e https://staging-solvo.<sub>.workers.dev   # against a version URL
E2E_ADMIN_EMAIL=… E2E_ADMIN_PASSWORD=… ./bin/e2e --admin
```

Nineteen checks, about three seconds, no browser downloaded.

## Why tier 1 looks like this

Three constraints decide the whole design:

1. **Nothing may listen on this host outside Docker** (house rule 2). That
   rules out `next dev`, `wrangler dev` and `opennextjs-cloudflare preview`,
   which is the usual way to test a Worker, because all three bind a port.
2. **A Cloudflare version URL runs against the PRODUCTION D1 and R2.**
   Cloudflare says so plainly — *"A Version URL runs one uploaded Worker
   version with the production resources configured for that version. It does
   not create isolated branch resources"*
   ([Compare workflows](https://developers.cloudflare.com/workers/previews/compare-workflows/)).
   So a pre-deploy target is available, but **only for read-only checks**.
3. Everything tier 1 asserts must therefore be a GET, or a POST that is
   expected to be *rejected*.

That is a real limit, not a shortcut: tier 1 cannot tell you that signing up
works. It can tell you that every page renders, that the gate holds, that a
bad password is refused, and that the specific things that have broken before
have not broken again.

## Tier 1 in detail

`tests/*.api.spec.ts`, run through Playwright's `request` fixture — the
runner, with no browser at all. Playwright's own docs: *"Sometimes you may
want to send requests to the server directly from Node.js without loading a
page"* ([API testing](https://playwright.dev/docs/api-testing)). Verified: it
runs with `PLAYWRIGHT_BROWSERS_PATH` pointing at an empty directory.

- `public.api.spec.ts` — anonymous. Every public page renders with real
  content; every gated page sends you to `/login` and leaks nothing in the
  redirect body; `/m/<id>` is never public; a wrong password sets no session.
  Plus regression guards for things that have actually broken:
  the consent links opening in a new tab, `/privacy` having a real back link,
  the favicon not being the framework's, and **redirects staying on the host
  you asked** (below).
- `admin.api.spec.ts` — signed in. Skipped unless `E2E_ADMIN_EMAIL` and
  `E2E_ADMIN_PASSWORD` are set. Asserts the people list links to records,
  the filters filter, the read-only house view serves **zero** inputs, and
  the storage figure counts house media only.

### Assert on what is rendered, not on the HTML

Next's RSC payload is a JSON blob inside `<script>` containing `"$undefined"`
for every absent prop, so a search for "undefined" in the raw HTML fires on
every page ever served. `tests/helpers.ts` strips scripts, styles and
comments first. This cost one false failure on the first run.

### The redirect trap

The route handlers answer form posts with an **absolute** redirect. Until
2026-10-07 that URL was always built from `SITE_URL`, so a form post against
any target other than production redirected the browser **into production**:
the session cookie was set on the test host, was not sent to production, and
the run failed as "login does not work" with a green build and no error
anywhere.

`src/lib/http.ts` now prefers the request's own host, but **only** when it is
a `*.workers.dev` or localhost name — anything else falls back to `SITE_URL`,
so a forged `Host` header cannot make these an open redirect. There is a test
for exactly this; if it ever fails, pre-deploy testing is silently broken.

## Tier 2 — a real browser

`tests/*.ui.spec.ts` and the `browser` project exist and are configured, but
**nothing is written against them yet**, because both ways of serving the app
to a browser need a decision first:

| Way | What it needs | Cost |
|---|---|---|
| `opennextjs-cloudflare preview` + Playwright `webServer` | a loopback listener on this Pi — i.e. an exception to house rule 2 | local D1/R2, writes are safe |
| A version URL | `"preview_urls": true` in `wrangler.jsonc`, which publishes a **public** `*.workers.dev` hostname | production D1/R2, so still read-only |

Playwright itself is ready: 1.63 ships real arm64 Chromium
([release notes](https://playwright.dev/docs/release-notes) — *"On Linux
arm64, Playwright now downloads the Chrome for Testing build of Chromium"*),
Debian 13 arm64 is a supported row, and the headless shell is a 115 MB
download / 266 MB on disk, ~476 MB RSS per worker. `playwright install
chromium --only-shell`; `--with-deps` is not needed here because Chromium's
libraries are already present.

For writes, the third option is `createTestHarness()`, which is already in
the installed wrangler 4.147 and can override `SITE_URL`, stub the `MAILER`
service binding so tests never send mail, apply the D1 migrations and reset
storage between tests
([docs](https://developers.cloudflare.com/workers/testing/test-harness/)). It
binds a loopback port too, so it needs the same decision.

## What not to use

- `next dev` — `next.config.ts` never calls `initOpenNextCloudflareForDev()`,
  so it would run with no bindings at all, in Node rather than workerd, and
  never touch `src/worker.ts`.
- `@cloudflare/vitest-plugin` (the renamed `vitest-pool-workers`) for e2e — no
  browser, and it injects compatibility flags you do not deploy with
  ([isolation](https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/)).
  It is a good fit later for unit-testing `src/lib/*.ts`.
- Writing anything to a version URL. That is production data.
