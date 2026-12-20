// Step 1 of the nightly pipeline: collect candidate videos from YouTube.
//
//   trusted channels (config/channels.yaml) ─┐
//                                            ├─▶ new video ids ─▶ full details ─▶ data/candidates.json
//   topic searches  (config/topics.yaml)  ───┘
//
// Trusted channels: every run checks the newest uploads, and also walks a few pages further back
// through the channel's history (data/backfill.json remembers where it got to), so their whole
// back catalogue ends up in the feed, not just recent videos.
// Videos already classified are skipped, so nothing is classified twice.
// Run with: npm run fetch   (needs YOUTUBE_API_KEY in .env or the environment)

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { pickQueries, toCandidate, type Candidate } from "./lib/candidates.js";
import { readJson, writeJson } from "./lib/store.js";
import { YouTube, type ChannelInfo } from "./lib/youtube.js";

export interface FetchOptions {
  root: string; // repo root (config/ and data/ live here)
  yt: YouTube;
  now?: Date;
  resultsPerSearch?: number;
  maxAgeDays?: number;
  log?: (msg: string) => void;
}

interface ChannelsConfig { channels: { handle: string; topic: string }[]; backfillPagesPerRun?: number }
/** Per channel handle: the playlist page token to continue the backfill from, or "done". */
type BackfillState = Record<string, string>;
interface TopicsConfig { maxSearchesPerRun: number; topics: Record<string, string[]> }

export async function runFetch(opts: FetchOptions) {
  const { root, yt, now = new Date(), resultsPerSearch = 10, maxAgeDays = 60, log = console.log } = opts;
  const channelsCfg = parse(await readFile(join(root, "config/channels.yaml"), "utf8")) as ChannelsConfig;
  const topicsCfg = parse(await readFile(join(root, "config/topics.yaml"), "utf8")) as TopicsConfig;

  const cachePath = join(root, "data/channels-cache.json");
  const seenPath = join(root, "data/seen.json");
  const candidatesPath = join(root, "data/candidates.json");
  const backfillPath = join(root, "data/backfill.json");
  const channelCache = await readJson<Record<string, ChannelInfo>>(cachePath, {});
  const seen = new Set(await readJson<string[]>(seenPath, []));
  const candidates = await readJson<Candidate[]>(candidatesPath, []);
  const backfill = await readJson<BackfillState>(backfillPath, {});
  // Trusted-channel videos are skipped only once they're classified (or waiting to be), not merely
  // "seen": earlier runs saw older channel videos but threw them away for being too old.
  const classified = new Set([
    ...Object.keys(await readJson<Record<string, unknown>>(join(root, "data/verdicts.json"), {})),
    ...candidates.map((c) => c.id),
  ]);

  // Video id -> where it came from. First source wins (trusted channel beats search).
  const found = new Map<string, { source: Candidate["source"]; topic: string }>();
  const add = (id: string, source: Candidate["source"], topic: string) => {
    const skip = source === "channel" ? classified.has(id) : seen.has(id);
    if (!skip && !found.has(id)) found.set(id, { source, topic });
  };

  // 1. Trusted channels. Handle -> uploads playlist is cached forever, so it's only looked up once.
  //    Each page of 50 uploads costs 1 quota unit, so even a 1,000-video channel is cheap.
  const backfillPages = channelsCfg.backfillPagesPerRun ?? 4;
  for (const { handle, topic } of channelsCfg.channels ?? []) {
    let info: ChannelInfo | null = channelCache[handle] ?? null;
    if (!info) {
      info = await yt.channelByHandle(handle);
      if (!info) { log(`⚠ channel not found: ${handle}`); continue; }
      channelCache[handle] = info;
    }
    const latest = await yt.uploadsPage(info.uploadsPlaylistId);
    for (const id of latest.ids) add(id, "channel", topic);

    // Backfill: continue from where the last run stopped (or from page 2 on the first run).
    let token: string | undefined = backfill[handle] ?? latest.nextPageToken;
    for (let page = 0; page < backfillPages && token && token !== "done"; page++) {
      const older = await yt.uploadsPage(info.uploadsPlaylistId, token);
      for (const id of older.ids) add(id, "channel", topic);
      token = older.nextPageToken;
    }
    backfill[handle] = token ?? "done";
  }

  // 2. Topic searches, capped to protect the quota.
  const day = Math.floor(now.getTime() / 86_400_000);
  const since = new Date(now.getTime() - 14 * 86_400_000);
  for (const { topic, query } of pickQueries(topicsCfg.topics ?? {}, topicsCfg.maxSearchesPerRun ?? 10, day)) {
    for (const id of await yt.search(query, since, resultsPerSearch)) add(id, "search", topic);
  }

  // 3. Full details for everything new, then filter.
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const fresh: Candidate[] = [];
  for (const v of await yt.videos([...found.keys()])) {
    seen.add(v.id); // mark seen even if filtered out, so we never pay for it again
    const meta = found.get(v.id)!;
    const c = toCandidate(v, meta.source, meta.topic, now);
    // Age limit only for search results; a trusted channel's old videos are still worth watching.
    if (c && (c.source === "channel" || Date.parse(c.publishedAt) >= cutoff)) fresh.push(c);
  }
  for (const id of found.keys()) seen.add(id); // deleted/private videos too

  await writeJson(cachePath, channelCache);
  await writeJson(backfillPath, backfill);
  await writeJson(seenPath, [...seen].sort());
  await writeJson(candidatesPath, [...candidates, ...fresh]);

  const shorts = fresh.filter((c) => c.isShort).length;
  log(`✓ ${fresh.length} new candidates (${shorts} Shorts, ${fresh.length - shorts} long form). Quota used: ~${yt.unitsUsed} units.`);
  return { fresh, unitsUsed: yt.unitsUsed };
}

// Run directly (not when imported by tests).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) {
    console.error("Missing YOUTUBE_API_KEY. Put it in .env (see .env.example) or the environment.");
    process.exit(1);
  }
  const root = fileURLToPath(new URL("..", import.meta.url));
  runFetch({ root, yt: new YouTube(key) }).catch((e) => { console.error(e); process.exit(1); });
}
