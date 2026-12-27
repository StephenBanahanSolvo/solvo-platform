# Solvo Platform

The web platform behind **[Solvo Home Services](https://solvohome.com)**, a membership home-maintenance business in Ericeira, Portugal. It is live and used to run the business day to day: clients sign up, request and approve work, and pay; the office proposes, schedules, reviews and invoices; technicians work from their phones on site.

This repository is a read-only showcase of the product: the functional specification that drives it, the design system, and the application code.

## What's here

| Path | What it is |
|---|---|
| [`docs/functional-spec.md`](docs/functional-spec.md) | The functional specification: about 415 numbered requirements across client screens, office (admin) screens, the technician flow and business rules, with a change log of every version. |
| [`DESIGN.md`](DESIGN.md) | The design system: colour tokens, type, components and the reasoning behind them. |
| [`app/`](app) | The application: Next.js 16 and React 19 on Cloudflare Workers, with about 57 pages, 77 API routes and 35 database migrations. |

## How it was built

I own the product: the business model, the specification, every requirement and its acceptance, and the decisions in the change log. The code was written by AI (Claude Code) working from that specification. A collaborator, Sam, built an earlier phase-1 prototype.

The working method:

1. **Spec first.** Every change in behaviour starts as an edit to the functional spec, with a new version and a change-log entry naming the requirement IDs.
2. **Review and accept.** Changes are proposed as tracked suggestions and accepted or rejected by me before any code is written.
3. **Build and test.** Each change is built against the requirement IDs, tested on a local copy, then deployed with automated checks against the live site.
4. **Real-world feedback.** Many requirements come from running real jobs. For example, A2-29 and A2-30 (jobs paid in advance, and releasing a job already paid) came from the first weeks of trading.

## Product highlights

- **Membership model (Solvo Plus)**: monthly credit, member hourly rates and free call-outs, applied automatically when a job is released.
- **Job lifecycle**: Requested → Proposed → Confirmed → In progress → Under review → Invoiced → Paid, with explicit rules for who can move a job between states.
- **Proposals and scheduling**: estimates with priced lines, several visits per job, a calendar that respects the owner's Google Calendar busy time, and calendar invitations to clients.
- **On-site flow for technicians**: tasks, before-and-after photos, a timer and quarter-hour billing with a grace period.
- **Office review**: correct hours and bill lines, then release the report and invoice, or record that the client has already paid.
- **Payments**: Stripe for memberships and Pay now, with cash, bank transfer and MB WAY recorded by the office.
- **Abuse protection**: bot checks and rate limits on sign-up and enquiries, added after a real bot attack.

## Stack

- Next.js 16 (App Router) and React 19, deployed to Cloudflare Workers via OpenNext
- Cloudflare D1 (SQLite) for data, R2 for photos, documents and static assets, and Cron Triggers for reminders
- Stripe, Google Calendar (busy-time read) and email via a separate mailer Worker
- Playwright end-to-end checks against the live site

## Running it

The app needs a Cloudflare account. In `app/wrangler.jsonc`, replace `<your-cloudflare-account-id>` and `<your-d1-database-id>`, create the D1 database and the R2 buckets named there, then:

```bash
cd app
npm ci
npx wrangler d1 migrations apply solvo-db --local
npm run preview
```

No credentials, client data or database contents are included in this repository.
