# CLAUDE.md

## What this is

`drop`: a ShareX-compatible file host, pastebin and URL shortener at https://drop.shiftbloom.studio. One Cloudflare
Worker, or the same code as one Node.js process (Docker image included). Five-character links on your own domain.
MIT licensed.

## Stack

TypeScript bundled by esbuild into two modules (`dist/index.js` API, `dist/ui.js` pages). Cloudflare Workers with R2
(files), D1 (metadata, source of truth), KV (link cache), Queues (thumbnail and AI jobs), Images, Workers AI,
rate limiting, Cron Trigger. Node >=26 (`engines`, `.node-version`) as build tool and second runtime
(`node:sqlite`, disk storage). Vitest for tests.

## Layout

- `src/index.ts` Worker entry: routes, uploads, `queue()` consumer, `scheduled()` cleanup
- `src/ui.ts`, `src/html.ts`, `src/assets.ts`, `src/brand.ts`, `src/bloom.ts` pages, styling, brand
- `src/safety.ts` file sniffing, block rules, metadata stripping; `src/frames.ts` GIF/PNG frame handling
- `src/requests.ts` token requests (Turnstile); `src/public.ts` public uploads; `src/mandate.ts` stem mandates; `src/albums.ts` albums (several files under one link)
- `src/posthog.ts`, `src/accesslog.ts` optional usage stats and logs; `src/util.ts` helpers
- `src/node/` Node runtime: `server.ts` (HTTP + `token` CLI), `bindings.ts` local stand-ins for R2/D1/KV/Queue/etc, `app.ts`, `tokens.ts`, `polyfills.ts`
- `migrations/` numbered D1 SQL migrations (applied on Node start, `wrangler d1 migrations apply` on Cloudflare)
- `test/` Vitest tests; `wrangler.jsonc`, `Dockerfile`, `compose.yaml`, `.dev.vars.example`, `.env.example`

## Commands

```bash
npm install
cp .dev.vars.example .dev.vars        # Workers dev secrets; never commit
npx wrangler d1 migrations apply drop-db --local
npm run dev                           # wrangler dev, http://localhost:8787
npm run dev:node                      # build:node + start, reads .env
npm run typecheck                     # tsc -p .
npm test                              # vitest run
npm run build                         # esbuild Worker + ui bundles
npm run build:node                    # esbuild Node server
npm run check                         # typecheck + tests + both builds (run before a PR)
npm run db:migrate                    # remote D1 migrations
npm run deploy                        # wrangler deploy
npm run token -- create <name> --days 90   # named API tokens on Node (also list, revoke)
```

CI runs typecheck, test, both builds and a `wrangler deploy --dry-run`.

## Conventions

- Conventional Commits; squash merge; English; Node 26.
- Add a numbered migration for every schema change; never edit an applied one.
- A new binding method used by the Worker must also be added to `src/node/bindings.ts` with a test in `test/node.test.ts`.
- Keep the privacy and security text in README and `ui.ts` in line with behavior.

## Gotchas

- `wrangler.jsonc` contains `<your-d1-database-id>` / `<your-kv-namespace-id>` placeholders; real IDs go into a deploy config generated at build time, never into the repo.
- `workers_dev` and `preview_urls` are off on purpose (they bypass the zone's WAF and rate limits).
- Ratelimit `namespace_id`s must be unique per Cloudflare account.
- `API_TOKEN`, `TURNSTILE_SECRET`, `MB_AUTH_KEY`, `POSTHOG_KEY` are secrets (`wrangler secret put`, `.dev.vars` or `.env`), never vars in committed files.
- Behind a proxy on Node, set `TRUST_PROXY`, otherwise clients can pick their own IP for rate limits.
- `ui.js` is bundled separately and marked external in the Worker build; keep both build steps in sync.
