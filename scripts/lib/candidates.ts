import { isShort, parseDuration } from "./duration.js";
import type { RawVideo } from "./youtube.js";

/** A video waiting to be classified. Written to data/candidates.json. */
export interface Candidate {
  id: string;
  url: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  durationSeconds: number;
  isShort: boolean;
  tags: string[];
  thumbnail: string;
  viewCount: number;
  /** Where we found it: "channel" (trusted list) or "search". */
  source: "channel" | "search";
  /** Topic from the config entry that found it. */
  topicHint: string;
  fetchedAt: string;
}

const DESCRIPTION_LIMIT = 1500; // enough for the classifier, keeps the JSON small

export function toCandidate(v: RawVideo, source: Candidate["source"], topicHint: string, now: Date): Candidate | null {
  // Skip live streams and premieres: no fixed duration and often not watchable yet.
  if (v.snippet.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") return null;
  const durationSeconds = parseDuration(v.contentDetails.duration);
  if (durationSeconds === 0) return null;
  const t = v.snippet.thumbnails;
  return {
    id: v.id,
    url: isShort(durationSeconds) ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
    title: v.snippet.title,
    description: v.snippet.description.slice(0, DESCRIPTION_LIMIT),
    channelId: v.snippet.channelId,
    channelTitle: v.snippet.channelTitle,
    publishedAt: v.snippet.publishedAt,
    durationSeconds,
    isShort: isShort(durationSeconds),
    tags: (v.snippet.tags ?? []).slice(0, 20),
    thumbnail: (t.high ?? t.medium ?? t.default ?? Object.values(t)[0])?.url ?? "",
    viewCount: Number(v.statistics?.viewCount ?? 0),
    source,
    topicHint,
    fetchedAt: now.toISOString(),
  };
}

/** Pick `max` queries from the flattened list, rotating the start point each day so all get a turn. */
export function pickQueries(topics: Record<string, string[]>, max: number, day: number): { topic: string; query: string }[] {
  const all = Object.entries(topics).flatMap(([topic, qs]) => qs.map((query) => ({ topic, query })));
  if (all.length <= max) return all;
  const start = (day * max) % all.length;
  return Array.from({ length: max }, (_, i) => all[(start + i) % all.length]);
}
