# 404less: agent guide

404less is a child of the [groot](https://github.com/AshikNesin/groot)
boilerplate: `packages/*`, root configs, `scripts/`, `docs/` and `.groot/` are
synced from groot (`pnpm groot:sync`); 404less's own code lives in `apps/web/`,
`site/`, `tests/worker/` and `tests/server/app/`. Groot's guides start at
[`docs/README.md`](./docs/README.md); the product design doc is
[`docs/DESIGN.md`](./docs/DESIGN.md).

Use **pnpm** for everything. Don't call `vp` directly (use `pnpm check`,
`pnpm test`, `pnpm build:client`). No npm or yarn.

## Non-negotiable rules

- **Never edit synced files for app needs.** `packages/**`, `scripts/**`,
  `*.config.*`, `tsconfig*.json`, `.github/workflows/**`, `docs/**` (except
  `docs/DESIGN.md`, `docs/demo/`) come from groot. A real fix belongs in groot
  (`pnpm groot:upstream`); a 404less-only file goes in an app-owned path or in
  `.groot/boilerplate-sync.json` → `additional_exclusions`.
- **Packages never import from `apps/`.** Apps import packages, never the reverse.
- **The public widget contract is frozen.** `/embed.js`, `POST /api/track`,
  `GET /api/suggestions` (paths, payloads, `Access-Control-Allow-Origin: *`)
  and `/mcp` are baked into customer sites and MCP clients. They are mounted
  outside `/api/v1` in `app.ts` and pinned by `tests/worker/groot-migration.test.ts`.
  Everything the dashboard calls lives under `/api/v1`.
- **Migrations: Drizzle only, and 0001–0007 are history.** Edit
  `apps/web/src/server/db/schema.ts`, run `pnpm db:generate`, commit
  `apps/web/drizzle/`. Never rename, regenerate or edit an applied migration:
  production D1 records them by file name in `d1_migrations` (the files
  0001–0007 were written by hand before groot and applied by wrangler).
  Pending migrations apply on the Worker's first request (`worker/boot.ts`).
- **Don't re-export core's `users`/`passkeys` tables** from the app schema.
  404less has its own `users` (text ids, magic-link auth); drizzle-kit would
  try to rewrite it.
- **Auth is 404less's own:** magic link + HMAC session cookie
  (`lib/auth.ts`, `middlewares/session.middleware.ts`), secret auto-generated
  in `app_meta`. Core's JWT/password/passkey routes are not mounted.
  `GET /api/v1/auth/me` answers in groot's envelope for `@groot/shell`'s
  session store.
- **No database transactions.** D1 has none; group writes with `batch([...])` (`db/index.ts`).
- **Zero-config self-hosting.** The Deploy button must boot with no secrets:
  `worker/boot.ts` fills groot's production secrets from `app_meta` when unset.
  Sign-in needs `RESEND_API_KEY` on any public host; only a loopback host
  (`localhost`) may return the magic link in the response (`auth.routes.ts`).
- **A change to a managed surface needs a changeset** (`pnpm changeset`, or a
  reason under `.no-release/`); `pnpm check:changesets` enforces it.

## Rules and their enforcers

R1 to R11 are groot's lint rules in `scripts/lint/boundaries.ts`, run by
`pnpm check`. `pnpm verify:static` runs every gate CI runs.

| Rule                                                                                               | Enforcer                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Packages never import from `apps/`.                                                                | R1                                         |
| `packages/core/src` uses Web APIs, not `node:` modules.                                            | R2                                         |
| Read env through core `env` or the `env` a route receives, never `process.env`.                    | R3                                         |
| Import `cn` from `@groot/ui/lib/utils`.                                                            | R4                                         |
| Render breadcrumbs with `Breadcrumbs` from `@groot/ui/breadcrumb`.                                 | R5a, R5b, R5c                              |
| UI primitives (Base UI, Radix, cmdk) are imported only in `packages/ui`; the app uses `@groot/ui`. | R10                                        |
| No transactions in `packages/`; D1 has none.                                                       | R7                                         |
| Only `bootstrap()` sets `db`; open D1 yourself only through `db/d1.ts`.                            | R8a, R8b                                   |
| Only the session guard sets the `SESSION_INVALID` code.                                            | R9                                         |
| Use `dayjs` for date/time manipulation, arithmetic, and part extraction.                           | R11                                        |
| Code and every test under `tests/` typecheck.                                                      | `pnpm typecheck`, run by the pre-push hook |
| No unused file or export.                                                                          | `pnpm check:dead`                          |
| Every path, link and `pnpm` script a doc names exists.                                             | `pnpm check:doc-refs`                      |
| Every GitHub Action is pinned to a commit SHA, never a tag.                                        | `pnpm check:action-pinning`                |
| UI colors come from design tokens.                                                                 | `pnpm check:tokens`                        |
| Change `schema.ts`, then commit `pnpm db:generate`'s SQL.                                          | Migrations gate in `scripts/gates.mjs`     |
| Never edit an applied migration.                                                                   | `pnpm check:migrations-immutable`          |

## Runtime

Production is Cloudflare Workers only (`apps/web/src/server/entry.worker.ts`):
D1, Durable Objects (`DigestDO` alert digests, `RateLimiterDO` ingest
limits), Static Assets, and two crons (the crawl tick every minute, retention
nightly). **No Cloudflare Queues**: the Free plan's 10k ops/day ran out within
one crawl. Crawling is the tick in `api/crawl/crawl.tick.ts` working through
`crawl_tasks` (the run's frontier: one row per URL per run, finished by
advancing `websites.crawl_cursor`, so a task costs no write when done). Keep it
inside the Free plan: every crawler fetch goes through `crawlerFetch()`
(`subrequests.ts`, 40 per tick of the 50 allowed), a tick with no work must not
write, and don't move crawl onto groot's jobs table (insert + claim + complete
per message eats the D1 write budget). Routes and services receive
the bindings as `c.env`/`env`; database access is Drizzle's query builder on
groot's `db` (`import { db, batch, … } from "apps/web/src/server/db"`), never
`env.DB`, except where no app boot exists (Durable Objects, `worker/boot.ts`),
which open the binding with `openD1()` (`db/d1.ts`). Use `batch()`/`batchAll()` instead of
`db.batch()` (better-sqlite3 has none) and `changes()` for affected-row counts.
D1 caps a statement at 100 bound parameters: batch single-row inserts rather
than one large multi-row insert. Schema keys are snake_case on purpose: rows
go to the client as-is, so the JSON keeps the column names.

`pnpm dev` runs the same app on Node with in-process stand-ins for the DOs
(`node-bindings.ts`) and a timer for the crawl tick; `pnpm dev:worker` runs
the real Worker locally.

## Principles

- Prefer simple, flat, readable code with minimal indirection.
- Thin Hono routes (`api/<feature>/<feature>.routes.ts`): parse/validate input,
  read bodies with `jsonBody()` (`lib/body.ts`),
  delegate to the feature service (`<feature>.service.ts`), map errors to status codes.
- Validate untrusted input at trust boundaries.
- Client code grouped by feature (`apps/web/src/client/features/<feature>/`);
  pages in `pages/`; primitives come from `@groot/ui`, which is Base UI underneath: compose with
  `render={<Link … />}`, not `asChild` (`pnpm check:tokens`
  enforces the design-system rules, see `docs/features/dls.md`).
- TanStack Query for server state; React Router (basename `/app`); list filters
  live in the URL.
- Light theme only. Graphite is the only brand colour (primary buttons, active
  nav, toggles, the data series); semantic colours appear only when they mean
  state. Tokens: `apps/web/src/client/styles.css` over `@groot/shell/index.css`.
- URL layout: marketing site at `/` (static HTML from `site/`), dashboard
  under `/app` (SPA shell app.html, login at `/app/login`). The Worker's
  `worker/static-assets.ts` maps `/` and `/<page>` to `<page>.html`, `/app/*`
  to app.html, everything else to `404.html` with a 404 status
  (`html_handling: none`).
- Keep free-tier ceilings in mind: batch D1 writes, cap per-site data, prune
  old events, stay inside the per-request CPU budget.

## Domain model

- `broken_links` is the managed list: one row per (site, url) with `status`
  open|resolved|ignored and `source` visitor|crawler|both. Both detectors upsert
  through `api/links/links.service.ts` (`recordVisitorHit`, `recordCrawlResult`);
  never write the table from routes.
- Visitor hits reopen resolved rows; crawler success resolves open rows;
  ignored rows stay ignored and never alert.
- `not_found_events` is the raw visitor log (pruned nightly); `link_checks` is
  crawler history (30 days).
- The live demo (`api/demo/demo.service.ts`, on with `DEMO_ENABLED`): `/app/demo`
  signs in as the shared `demo-user`, whose `demo-` sites are fiction written
  straight to the tables and rewritten on the first visit after 24 h. The
  session middleware refuses its writes; ingest and the crawl tick skip
  `demo-` sites. Keep both guards when adding a write path or a site loop.
- `known_urls` (sitemap import + crawler) feeds suggestions. `title` is the
  page's real `<title>`: imports store none, and the crawl tick reads them
  with whatever fetch budget a tick has left (`title_checked_at` marks a
  finished attempt). The ranker drops a title 3+ pages share.

## Commands

- `pnpm dev:worker`: build SPA + site, run the Worker in workerd (:8787)
- `pnpm dev`: Node + Vite HMR (open `/app`)
- `pnpm build:client`: `vp build` then `site/build.mjs` (the SPA shell, app.html,
  marketing pages, sitemap, robots)
- `pnpm build:og`: re-render Open Graph images (Playwright; committed output)
- `pnpm test:worker`: 404less integration suites in workerd (the main safety net)
- `pnpm test` / `pnpm test:client`: groot's Node and client suites
- `pnpm typecheck` · `pnpm check` · `pnpm check:tokens` · `pnpm check:worker`
- `pnpm db:generate`: after a schema change
- `pnpm deploy:worker`: build + `wrangler deploy` (migrations apply on first request)
- `pnpm groot:check` / `pnpm groot:sync`: boilerplate updates
