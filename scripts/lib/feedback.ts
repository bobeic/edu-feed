// Votes from the app reach the repo as GitHub issues (one tap in the app opens a prefilled issue).
// The nightly job imports them into data/feedback.json, then closes the issues.

import type { FeedbackExample } from "./prompt.js";

export interface Vote {
  id: string;
  vote: "up" | "down";
  title: string;
  channelTitle: string;
  at: string; // ISO time of the vote
}

const MARKER = "edu-feed-votes";

/** Is this issue a batch of votes from the app? */
export function isVotesIssue(body: string): boolean {
  return body.includes(`<!-- ${MARKER} -->`);
}

/** Pull the votes out of an issue body. Expects a ```json block after the marker; ignores anything malformed. */
export function parseVotes(body: string): Vote[] {
  if (!body.includes(MARKER)) return [];
  const m = /```json\s*([\s\S]*?)```/.exec(body);
  if (!m) return [];
  try {
    const raw = JSON.parse(m[1]);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (v): v is Vote =>
        v && typeof v.id === "string" && (v.vote === "up" || v.vote === "down") &&
        typeof v.title === "string" && typeof v.channelTitle === "string" && typeof v.at === "string",
    );
  } catch {
    return [];
  }
}

/** Merge new votes into the store: one per video, latest wins. */
export function mergeVotes(existing: Record<string, Vote>, incoming: Vote[]): Record<string, Vote> {
  const out = { ...existing };
  for (const v of incoming) if (!out[v.id] || out[v.id].at <= v.at) out[v.id] = v;
  return out;
}

/** The most recent votes, balanced between 👍 and 👎, as examples for the classifier prompt. */
export function examplesFrom(votes: Record<string, Vote>, max = 30): FeedbackExample[] {
  const recent = Object.values(votes).sort((a, b) => b.at.localeCompare(a.at));
  const ups = recent.filter((v) => v.vote === "up").slice(0, max / 2);
  const downs = recent.filter((v) => v.vote === "down").slice(0, max / 2);
  return [...ups, ...downs].map(({ title, channelTitle, vote }) => ({ title, channelTitle, vote }));
}
