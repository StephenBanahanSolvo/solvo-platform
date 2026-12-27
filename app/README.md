# Solvo app

Next.js 16 app deployed to Cloudflare Workers with OpenNext. See the [top-level README](../README.md) for an overview and [the functional spec](../docs/functional-spec.md) for what each screen does; requirement IDs (for example A2-30) appear in code comments next to the code that implements them.

- `src/app`: pages and API routes
- `src/lib`: domain logic (jobs and statuses, billing, rates, credit, email, calendar)
- `src/components`: shared UI
- `migrations`: D1 schema, in order
- `mailer`: the separate email Worker
- `tests`: Playwright checks
