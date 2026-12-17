import { describe, expect, it } from "vitest";
import type { FeedItem } from "../web/src/feed.js";
import { load, markSynced, markWatched, save, toggleVote, unsynced, visible } from "../web/src/votes.js";

const item = (id: string): FeedItem => ({
  id, url: "", title: id, channelTitle: "c", publishedAt: "", durationSeconds: 40, isShort: true, thumbnail: "",
  verdict: { educational: true, score: 80, topic: "ai", reason: "" },
});
const empty = () => ({ votes: {}, watched: {} });

describe("votes", () => {
  it("toggles a thumb on and off, and switches between up and down", () => {
    let s = toggleVote(empty(), item("a"), "up");
    expect(s.votes.a.vote).toBe("up");
    s = toggleVote(s, item("a"), "down");
    expect(s.votes.a.vote).toBe("down");
    s = toggleVote(s, item("a"), "down");
    expect(s.votes.a).toBeUndefined();
  });

  it("hides 👎 and puts watched videos last", () => {
    let s = toggleVote(empty(), item("b"), "down");
    s = markWatched(s, "a");
    expect(visible([item("a"), item("b"), item("c")], s).map((i) => i.id)).toEqual(["c", "a"]);
  });

  it("tracks which votes still need sending", () => {
    let s = toggleVote(toggleVote(empty(), item("a"), "up"), item("b"), "up");
    s = markSynced(s, ["a"]);
    expect(unsynced(s).map((v) => v.id)).toEqual(["b"]);
  });

  it("survives a save/load round trip and bad stored data", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    save(store, markWatched(empty(), "x"));
    expect(load(store).watched.x).toBe(true);
    mem.set("edu-feed-state", "{oops");
    expect(load(store)).toEqual(empty());
  });
});
