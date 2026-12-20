import { describe, expect, it } from "vitest";
import { mergeFeed, passes, type ClassifierConfig } from "../scripts/lib/feed.js";
import { candidate, verdict } from "./fixtures.js";

const cfg: ClassifierConfig = { model: "m", batchSize: 2, minScore: 65, minScoreTrusted: 50, excludedTopics: ["news", "politics"], feedMaxAgeDays: 30 };

describe("passes", () => {
  it("needs educational and a high enough score", () => {
    expect(passes(candidate("a"), verdict("a"), cfg)).toBe(true);
    expect(passes(candidate("a"), verdict("a", { educational: false }), cfg)).toBe(false);
    expect(passes(candidate("a"), verdict("a", { score: 60 }), cfg)).toBe(false);
  });

  it("has a lower bar for trusted channels", () => {
    expect(passes(candidate("a", { source: "channel" }), verdict("a", { score: 55 }), cfg)).toBe(true);
    expect(passes(candidate("a", { source: "channel" }), verdict("a", { score: 45 }), cfg)).toBe(false);
  });

  it("drops excluded topics whatever the score", () => {
    expect(passes(candidate("a"), verdict("a", { topic: "Politics", score: 99 }), cfg)).toBe(false);
  });
});

describe("mergeFeed", () => {
  const now = new Date("2026-12-17T00:00:00Z");
  it("dedupes, drops old videos and sorts newest first", () => {
    const item = (id: string, publishedAt: string) => ({ ...candidate(id, { publishedAt }), verdict: verdict(id) });
    const out = mergeFeed(
      [item("old", "2026-10-01T00:00:00Z"), item("a", "2026-12-10T00:00:00Z")],
      [item("a", "2026-12-10T00:00:00Z"), item("b", "2026-12-16T00:00:00Z")],
      30, now,
    );
    expect(out.map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("keeps old trusted-channel videos and puts trusted channels first", () => {
    const item = (id: string, publishedAt: string, source: "channel" | "search") =>
      ({ ...candidate(id, { publishedAt, source, description: "x".repeat(1000) }), verdict: verdict(id) });
    const out = mergeFeed(
      [item("oldTrusted", "2019-01-01T00:00:00Z", "channel"), item("newSearch", "2026-12-16T00:00:00Z", "search")],
      [item("newTrusted", "2026-12-10T00:00:00Z", "channel")],
      30, now,
    );
    expect(out.map((i) => i.id)).toEqual(["newTrusted", "oldTrusted", "newSearch"]);
    expect(out[0].description.length).toBe(200); // trimmed: the app doesn't show it
  });
});
