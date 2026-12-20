import type { Candidate } from "./candidates.js";
import type { Verdict } from "./classifier.js";

export interface ClassifierConfig {
  model: string;
  batchSize: number;
  minScore: number;
  minScoreTrusted: number;
  excludedTopics: string[];
  feedMaxAgeDays: number;
}

/** A video in the app's feed: the candidate plus Claude's verdict. */
export type FeedItem = Candidate & { verdict: Verdict };

/** Does this video make it into the feed? */
export function passes(c: Candidate, v: Verdict, cfg: ClassifierConfig): boolean {
  if (!v.educational) return false;
  if (cfg.excludedTopics.includes(v.topic.toLowerCase())) return false;
  const bar = c.source === "channel" ? cfg.minScoreTrusted : cfg.minScore;
  return v.score >= bar;
}

const FEED_DESCRIPTION_LIMIT = 200; // the app doesn't show descriptions; keeps feed.json small

/**
 * Merge new items into the feed: dedupe by id, drop old search results (trusted-channel videos
 * never expire), then trusted channels first and newest first within each group.
 */
export function mergeFeed(existing: FeedItem[], added: FeedItem[], maxAgeDays: number, now: Date): FeedItem[] {
  const byId = new Map<string, FeedItem>();
  for (const item of [...existing, ...added]) {
    byId.set(item.id, { ...item, description: item.description.slice(0, FEED_DESCRIPTION_LIMIT) });
  }
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const trustedFirst = (i: FeedItem) => (i.source === "channel" ? 0 : 1);
  return [...byId.values()]
    .filter((i) => i.source === "channel" || Date.parse(i.publishedAt) >= cutoff)
    .sort((a, b) => trustedFirst(a) - trustedFirst(b) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}
