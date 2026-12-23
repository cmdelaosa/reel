# Reel

**An invite-only tracker for TV, film and games, built for a small group of friends — live at
[reel-app.com](https://reel-app.com).**

Reel replaced [TV Time](https://www.tvtime.com/) for our group when it shut down: what you're
watching, what's next tonight, when shows return, how everyone rated them — with your whole
history imported from TV Time's GDPR export. It has since grown two more modes, **Movies** and
**Games**, that share the same library, wall and friends.

![Reel landing page](docs/assets/landing.png)

## Features

- **Three modes, one app** — TV, Movies and Games, switched from the top bar, each with its own
  accent colour. Same library, same wall, same friends; the pages change only where the medium
  demands it (a film is atomic, so no "continue watching"; a game's progress is hours, not episodes).
- **Tonight** — what's next across everything you follow, one tap to mark watched.
- **Calendar** — upcoming episodes with real air *times* (TVmaze), shown in your timezone. In
  Movies it becomes **Releases**, where a film can appear twice: once for cinemas, once for streaming.
- **Ratings** — TMDB + IMDb scores per show and per episode, with a per-season episode graph
  (IMDb figures imported from IMDb's own published datasets — no scraping).
- **Friends** — activity feed with emoji reactions, taste-match %, per-friend comparison, stats.
  The wall mixes all three media and folds bulk adds ("added 39 games to their library").
- **Where to watch** — streaming providers for *your* country, not the show's US network.
- **Alerts** — a daily job that tells you when a show you follow has something new, and when a
  film you're waiting for reaches cinemas or streaming — in-app always, by email if you ask.
- **Import / export** — one-shot import from a TV Time GDPR zip, from **Steam**, or from
  **Nintendo Switch** with nothing but your friend code (hours included, and a button to keep
  them up to date); you give each game its state and score on the way in. Full export of your own
  data anytime.
- **Yearly recap** — your year in series, films and games, one card at a time, with a public link
  for people without an account if you choose to create one.
- **EN/ES**, installable PWA, invite-only signup.

## Stack

| Layer | Choice |
|---|---|
| Frontend | React + TypeScript (strict) + Vite, TanStack Query, zod on every boundary |
| Backend | Supabase — Postgres with RLS as the *only* authorization layer, Deno Edge Functions, pg_cron |
| Metadata | TMDB (TV + film), TVmaze (air times), IMDb datasets (ratings), IGDB (games), Steam Web API and the Nintendo Switch Online app API (library imports) |
| Hosting | Cloudflare Workers (static assets + SPA fallback) |
| Email | Resend (magic links, daily digests) |
| CI / tests | vitest (287 unit tests on pure domain logic), Playwright e2e against a full local Supabase stack — including an [RLS isolation spec](app/e2e/rls.spec.ts) — GitHub Actions |

## How it was built

The process is part of the repo, on purpose:

1. [DESIGN.md](DESIGN.md) — the product decisions, from a structured design interview.
2. [prototype/](prototype/) — a frozen UI prototype used to validate the design before the real build.
3. [docs/PLAN.md](docs/PLAN.md) + [docs/phases/](docs/phases/) — the build, specified commit-by-commit
   and executed in order (largely by a coding agent, under review), with `npm run check` green on every commit.
4. [docs/AUDIT-2026-07-12.md](docs/AUDIT-2026-07-12.md) — a 65-finding production-readiness audit run
   before the URL left my hands, and the fixes that came out of it.
5. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — stack, schema, RLS model and conventions;
   [docs/DEPLOY.md](docs/DEPLOY.md) and [docs/MIGRATION-CLOUDFLARE.md](docs/MIGRATION-CLOUDFLARE.md)
   are the operational runbooks.
6. [docs/TODO.md](docs/TODO.md) — what's known to need fixing and isn't fixed yet.

## Running it locally

Prerequisites: Node 22+, Docker (running), and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
# backend — from the repo root
supabase start               # boots the local stack (Postgres, Auth, functions)
supabase db reset            # applies migrations + a dev seed with demo users

# frontend
cd app
npm install
cp .env.example .env.local   # point it at the local stack (URL + anon key from `supabase status`)
npm run dev
```

The dev seed creates demo accounts (`cmo@example.com` / `password123`, plus two friends) and
open invite codes so every flow is walkable without real data. `npm run check`
(typecheck + lint + unit tests) is the gate CI runs on every push; `npm run test:e2e` drives
the Playwright suite against the local stack.

`./verificar.sh` at the repo root runs everything CI checks — `npm run check`, the Deno
type-check and tests for the edge functions, and the guard against two migrations claiming
the same number — in about ten seconds, before you push. It only runs the sections your
change touches; `--todo` forces all three.

Claude Code talks to the local stack over MCP: `.mcp.json` registers `supabase-local`
(`http://localhost:54321/mcp`, the `[api]` port in `supabase/config.toml`) and
`.claude/settings.json` enables it — the local database is disposable, `supabase db reset`
regenerates it. The hosted project is configured outside the repo, in local scope and
read-only: `claude mcp add --scope local --transport http supabase "https://mcp.supabase.com/mcp?read_only=true"`.

The production instance is invite-only and its API keys are not in this repo — see
[docs/DEPLOY.md](docs/DEPLOY.md) for what a real deployment needs.

## Data sources

This product uses the [TMDB](https://www.themoviedb.org/) API but is not endorsed or certified
by TMDB. Air times come from the [TVmaze](https://www.tvmaze.com/api) API (CC BY-SA). IMDb
ratings come from [IMDb's non-commercial datasets](https://developer.imdb.com/non-commercial-datasets/).
Game metadata comes from [IGDB](https://www.igdb.com/); the optional library imports talk to the
[Steam Web API](https://steamcommunity.com/dev) and to the Nintendo Switch Online app's API, and
Reel is not affiliated with Valve or Nintendo.

## License

[MIT](LICENSE)
