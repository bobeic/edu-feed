// 👍/👎 and "watched" state, kept in the browser (localStorage). DOM-free so it can be tested.
import type { FeedItem } from "./feed.js";

export interface Vote { id: string; vote: "up" | "down"; title: string; channelTitle: string; at: string; synced?: boolean }
export interface State { votes: Record<string, Vote>; watched: Record<string, true> }
type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "edu-feed-state";
export const REPO = "bobeic/edu-feed";

export function load(store: Store): State {
  try {
    const s = JSON.parse(store.getItem(KEY) ?? "");
    return { votes: s.votes ?? {}, watched: s.watched ?? {} };
  } catch {
    return { votes: {}, watched: {} };
  }
}

export function save(store: Store, state: State): void {
  store.setItem(KEY, JSON.stringify(state));
}

/** Tap a thumb: sets it, or clears it if it was already set (toggle). */
export function toggleVote(state: State, item: FeedItem, vote: "up" | "down", now = new Date()): State {
  const votes = { ...state.votes };
  if (votes[item.id]?.vote === vote) delete votes[item.id];
  else votes[item.id] = { id: item.id, vote, title: item.title, channelTitle: item.channelTitle, at: now.toISOString() };
  return { ...state, votes };
}

export function markWatched(state: State, id: string): State {
  return state.watched[id] ? state : { ...state, watched: { ...state.watched, [id]: true } };
}

/** What to show: hide 👎'd videos, and put unwatched ones first (keeping feed order within each group). */
export function visible(items: FeedItem[], state: State): FeedItem[] {
  const shown = items.filter((i) => state.votes[i.id]?.vote !== "down");
  return [...shown.filter((i) => !state.watched[i.id]), ...shown.filter((i) => state.watched[i.id])];
}

export function unsynced(state: State): Vote[] {
  return Object.values(state.votes).filter((v) => !v.synced);
}

function issueTitle(votes: Vote[], now: Date) {
  return `Feedback ${now.toISOString().slice(0, 10)} (${votes.length} vote${votes.length === 1 ? "" : "s"})`;
}

function issueBody(votes: Vote[]) {
  const payload = votes.map(({ id, vote, title, channelTitle, at }) => ({ id, vote, title, channelTitle, at }));
  return [
    "<!-- edu-feed-votes -->",
    "Votes from the edu-feed app. The nightly job imports these and closes this issue.",
    "",
    "```json",
    JSON.stringify(payload),
    "```",
  ].join("\n");
}

/** A prefilled "new issue" link carrying the votes (fallback when no GitHub key is set). */
export function issueUrl(votes: Vote[], now = new Date()): string {
  const q = new URLSearchParams({ title: issueTitle(votes, now), labels: "feedback", body: issueBody(votes) });
  return `https://github.com/${REPO}/issues/new?${q}`;
}

type FetchLike = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;

/**
 * Send votes straight to GitHub as an issue, using the key saved on this device.
 * The nightly job imports and closes it, same as the manual way. Returns true on success.
 */
export async function sendVotes(token: string, votes: Vote[], fetchFn: FetchLike = fetch, now = new Date()): Promise<boolean> {
  const res = await fetchFn(`https://api.github.com/repos/${REPO}/issues`, {
    method: "POST",
    keepalive: true, // lets the request finish even if the app is being closed
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
    body: JSON.stringify({ title: issueTitle(votes, now), body: issueBody(votes), labels: ["feedback"] }),
  });
  return res.ok;
}

export function markSynced(state: State, ids: string[]): State {
  const votes = { ...state.votes };
  for (const id of ids) if (votes[id]) votes[id] = { ...votes[id], synced: true };
  return { ...state, votes };
}
