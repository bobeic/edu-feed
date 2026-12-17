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

/** Merge new items into the feed: dedupe by id, drop old ones, newest first. */
export function mergeFeed(existing: FeedItem[], added: FeedItem[], maxAgeDays: number, now: Date): FeedItem[] {
  const byId = new Map<string, FeedItem>();
  for (const item of [...existing, ...added]) byId.set(item.id, item);
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  return [...byId.values()]
    .filter((i) => Date.parse(i.publishedAt) >= cutoff)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}
