# edu-feed: spec

A personal, YouTube-powered feed that shows **only videos I'd actually learn something from**.
It's a filter on top of YouTube: a nightly job collects candidate videos, Claude judges each one,
and a small web app shows what passed.

## Goals

- Replace aimless scrolling with something productive, without losing the "just one more" feel.
- Learn as I go: the feed should get closer to my taste over time (feedback + trusted channels).
- Cost close to nothing to run: no server, free hosting, cheap AI calls.

## Non-goals (for now)

- TikTok. It has no public feed API.
- Multiple users, accounts, or logins. This is just for me.
- Downloading or re-hosting videos. We only embed YouTube's player.

## What counts as "educational"

The test is **"would I actually learn something from this?"** It's deliberately broad: any topic is
fine if the video teaches a concept, a skill, or a useful explanation.

| Counts | Doesn't count |
| --- | --- |
| Explainers, tutorials, lectures, deep dives, how-tos | Reactions, vlogs, pranks, drama |
| Video essays with real substance | Clickbait with no payoff, pure hype |
| Gaming guides that teach (e.g. jungle pathing, wave management) | Gameplay highlights, funny moments, let's plays |
| Workout technique, training science, nutrition evidence | "What I eat in a day" with no information |
| AI: how models work, tools, building with AI | News and politics (excluded for now) |

**Favourite topics** (boost these): AI, workout / physical health, gaming *guides*.
**Excluded topics** (hide entirely for now): news, politics.

## Two modes

| | Scroll mode | Watch mode |
| --- | --- | --- |
| Content | Shorts (≤ 3 min) | Long form (> 3 min) |
| Device | Phone | Laptop |
| Layout | Full-screen vertical swipe, one video at a time, autoplay | Grid of thumbnails, click to watch |

YouTube's API has no "is this a Short?" flag, so we treat **duration ≤ 180 s** as a Short.

## How it works

```
 nightly GitHub Action                                    GitHub Pages (static site)
 ┌──────────────────────────────────────────────┐         ┌─────────────────────────┐
 │ 1. fetch    YouTube Data API → candidates     │         │ reads data/feed.json    │
 │ 2. classify Claude (Haiku) → keep / drop      │ ──────▶ │ Scroll mode / Watch mode│
 │ 3. write    data/feed.json, commit to repo    │         │ 👍 / 👎 saved locally   │
 └──────────────────────────────────────────────┘         └─────────────────────────┘
```

### 1. Fetcher

- **Sources**
  - `config/channels.yaml`: trusted channels. Cheap to read (via each channel's uploads playlist).
    Each run reads the newest uploads and also walks a few pages further back (`data/backfill.json`
    remembers where), so a channel's whole back catalogue is fetched, not just new videos.
  - `config/topics.yaml`: search queries per topic (e.g. "how transformers work", "hypertrophy science").
- Gets title, description, channel, duration, publish date, thumbnail, view count.
- Skips videos already seen (tracked in `data/seen.json`).
- **Quota:** the free YouTube Data API quota is 10,000 units a day. A search costs about 100 units and a
  playlist or video lookup about 1, so trusted channels are much cheaper than searches. Keep it to about 20 searches a night.

### 2. Classifier

- Input: title, description, channel name, duration, YouTube tags.
  (Transcripts aren't available through the official API for other people's videos, so v1 doesn't use them.)
- Calls Claude (Haiku, the cheapest model) with a prompt built from the "What counts" section above, plus
  my recent 👍/👎 examples once they exist.
- Output per video: `{ educational: boolean, score: 0-100, topic: string, reason: string }`.
- Videos from trusted channels still get classified, but with a lower bar to pass.
- Results are cached so a video is never paid for twice.

### 3. Feed file

`data/feed.json`: a list of approved videos with the fields above and the classifier result. Trusted
channels first, newest first within each group. Search results expire after `feedMaxAgeDays`;
trusted-channel videos never expire.

### 4. Web app

- Static site (no server), installable on the phone home screen (PWA).
- Mode switch between Scroll and Watch. Defaults to Scroll on narrow screens and Watch on wide ones.
- Embedded YouTube player.
- 👍 / 👎 on every video, saved in the browser (localStorage). 👎'd videos are hidden; watched ones move to the end.
- Votes send themselves a few seconds after you tap (and when the app is closed) as a GitHub issue,
  using a fine-grained GitHub key (Issues: read/write on edu-feed only) saved once on the device. Without
  a key, the header button offers that setup or a prefilled issue to send by hand. The nightly job imports it into
  `data/feedback.json`, removes 👎'd videos from the feed for every device, closes the issue, and gives Claude
  the latest 👍/👎 as examples so the feed learns your taste.

## Build plan (one small PR each)

1. **Spec**: this file + CLAUDE.md.
2. **Fetcher**: pulls candidates into a JSON file. Runs locally with a YouTube API key.
3. **Classifier**: Claude keep/drop + cache. Produces `data/feed.json`.
4. **Feed UI**: Scroll mode + Watch mode reading `feed.json`, deployed to GitHub Pages.
5. **Feedback**: 👍/👎, hide watched, feed into the classifier prompt.
6. **Nightly agent**: GitHub Action on a schedule runs fetch → classify → commit.

## Secrets

Stored as GitHub Actions secrets, never in code:
- `YOUTUBE_API_KEY`
- `ANTHROPIC_API_KEY`

## Open questions

- Should channels I 👍 a lot get added to `channels.yaml` automatically?
- Any daily limit on Scroll mode (e.g. stop after 30 Shorts)?
