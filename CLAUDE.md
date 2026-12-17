# CLAUDE.md

Briefing for any Claude session working in this repo. Read `SPEC.md` first: it's the source of truth
for what we're building.

## Project in one line

A personal YouTube feed that only shows educational videos: a nightly job fetches and classifies videos
with Claude, and a static web app (Scroll mode for Shorts, Watch mode for long form) shows the result.

## Stack

- **Language:** TypeScript everywhere (fetcher, classifier, web app).
- **Runtime:** Node 22.
- **Web app:** Vite, vanilla TS (no framework unless one is clearly needed), deployed to GitHub Pages as a PWA.
- **Jobs:** Node scripts under `scripts/`, run by GitHub Actions on a schedule.
- **AI:** Anthropic SDK (`@anthropic-ai/sdk`), cheapest Haiku model for classification.
- **Tests:** Vitest.

## Layout (planned)

```
config/      channels.yaml, topics.yaml (what to fetch), classifier.yaml (how strict)
scripts/     fetch.ts, classify.ts         (nightly pipeline)
data/        candidates.json, seen.json, verdicts.json, feed.json, feedback.json  (pipeline output, committed)
web/         the Vite app
.github/     workflows (nightly job, Pages deploy)
```

## Rules

- **Small PRs.** One slice of the build plan in `SPEC.md` per PR. Keep the diff easy to review.
- **Never commit secrets.** API keys come from env vars (`YOUTUBE_API_KEY`, `ANTHROPIC_API_KEY`);
  locally from `.env` (gitignored), in CI from GitHub Actions secrets.
- **Protect the YouTube quota** (10,000 units a day). Prefer playlist and video lookups (1 unit) over search
  (100 units). Batch `videos.list` calls (up to 50 ids each).
- **Never classify the same video twice.** Check the cache first.
- **Keep it free to run.** No paid hosting and no database. JSON files in the repo are the store.
- **Tests for logic:** parsing, filtering, the Shorts cut-off (≤ 180 s), and prompt building. Mock network calls.
- The owner (Toby) is learning the workflow, so PR descriptions should briefly say *why* each change was made.

## Commands

```
npm install          # once
npm test             # Vitest, no network needed
npm run typecheck    # tsc
npm run import-feedback  # step 0: 👍/👎 issues -> data/feedback.json (Actions only)
npm run fetch        # step 1: YouTube -> data/candidates.json (needs YOUTUBE_API_KEY in .env)
npm run classify     # step 2: Claude -> data/verdicts.json + data/feed.json (needs ANTHROPIC_API_KEY)
npm run pipeline     # both, in order
npm run dev          # web app at localhost:5173 (serves data/feed.json)
npm run build        # static site -> dist/ (feed.json copied in)
```
Copy `.env.example` to `.env` for local runs. CI (`.github/workflows/ci.yml`) runs typecheck + tests on every PR. `pages.yml` deploys the site on every push to main.
`nightly.yml` runs the pipeline at 04:00 UTC (or on demand from the Actions tab), commits `data/`, then builds and deploys Pages in the same job.
Web app code lives in `web/src/`; keep DOM-free logic in `web/src/feed.ts` so it can be unit tested.
