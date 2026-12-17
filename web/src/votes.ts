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

/** A prefilled "new issue" link carrying the votes. The nightly job imports and closes it. */
export function issueUrl(votes: Vote[], now = new Date()): string {
  const payload = votes.map(({ id, vote, title, channelTitle, at }) => ({ id, vote, title, channelTitle, at }));
  const body = [
    "<!-- edu-feed-votes -->",
    "Votes from the edu-feed app. Just press **Create**: the nightly job imports these and closes this issue.",
    "",
    "```json",
    JSON.stringify(payload),
    "```",
  ].join("\n");
  const q = new URLSearchParams({ title: `Feedback ${now.toISOString().slice(0, 10)} (${votes.length} votes)`, labels: "feedback", body });
  return `https://github.com/${REPO}/issues/new?${q}`;
}

export function markSynced(state: State, ids: string[]): State {
  const votes = { ...state.votes };
  for (const id of ids) if (votes[id]) votes[id] = { ...votes[id], synced: true };
  return { ...state, votes };
}
