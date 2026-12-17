// Step 1 of the nightly pipeline: collect candidate videos from YouTube.
//
//   trusted channels (config/channels.yaml) ─┐
//                                            ├─▶ new video ids ─▶ full details ─▶ data/candidates.json
//   topic searches  (config/topics.yaml)  ───┘
//
// Videos already seen (data/seen.json) are skipped, so nothing is fetched or classified twice.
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
  uploadsPerChannel?: number;
  resultsPerSearch?: number;
  maxAgeDays?: number;
  log?: (msg: string) => void;
}

interface ChannelsConfig { channels: { handle: string; topic: string }[] }
interface TopicsConfig { maxSearchesPerRun: number; topics: Record<string, string[]> }

export async function runFetch(opts: FetchOptions) {
  const { root, yt, now = new Date(), uploadsPerChannel = 10, resultsPerSearch = 10, maxAgeDays = 60, log = console.log } = opts;
  const channelsCfg = parse(await readFile(join(root, "config/channels.yaml"), "utf8")) as ChannelsConfig;
  const topicsCfg = parse(await readFile(join(root, "config/topics.yaml"), "utf8")) as TopicsConfig;

  const cachePath = join(root, "data/channels-cache.json");
  const seenPath = join(root, "data/seen.json");
  const candidatesPath = join(root, "data/candidates.json");
  const channelCache = await readJson<Record<string, ChannelInfo>>(cachePath, {});
  const seen = new Set(await readJson<string[]>(seenPath, []));
  const candidates = await readJson<Candidate[]>(candidatesPath, []);

  // Video id -> where it came from. First source wins (trusted channel beats search).
  const found = new Map<string, { source: Candidate["source"]; topic: string }>();
  const add = (id: string, source: Candidate["source"], topic: string) => {
    if (!seen.has(id) && !found.has(id)) found.set(id, { source, topic });
  };

  // 1. Trusted channels. Handle -> uploads playlist is cached forever, so it's only looked up once.
  for (const { handle, topic } of channelsCfg.channels ?? []) {
    let info: ChannelInfo | null = channelCache[handle] ?? null;
    if (!info) {
      info = await yt.channelByHandle(handle);
      if (!info) { log(`⚠ channel not found: ${handle}`); continue; }
      channelCache[handle] = info;
    }
    for (const id of await yt.latestUploads(info.uploadsPlaylistId, uploadsPerChannel)) add(id, "channel", topic);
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
    if (c && Date.parse(c.publishedAt) >= cutoff) fresh.push(c);
  }
  for (const id of found.keys()) seen.add(id); // deleted/private videos too

  await writeJson(cachePath, channelCache);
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
