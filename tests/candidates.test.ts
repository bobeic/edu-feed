import { describe, expect, it } from "vitest";
import { pickQueries, toCandidate } from "../scripts/lib/candidates.js";
import { rawVideo } from "./fixtures.js";

const now = new Date("2026-12-17T00:00:00Z");

describe("toCandidate", () => {
  it("maps a long video", () => {
    const c = toCandidate(rawVideo("a"), "channel", "ai", now)!;
    expect(c).toMatchObject({ id: "a", isShort: false, durationSeconds: 600, viewCount: 1234, url: "https://www.youtube.com/watch?v=a" });
  });

  it("uses the /shorts URL for Shorts", () => {
    const c = toCandidate(rawVideo("s", {}, "PT40S"), "search", "fitness", now)!;
    expect(c.isShort).toBe(true);
    expect(c.url).toBe("https://www.youtube.com/shorts/s");
  });

  it("skips live streams and zero-length videos", () => {
    expect(toCandidate(rawVideo("l", { liveBroadcastContent: "live" }), "search", "ai", now)).toBeNull();
    expect(toCandidate(rawVideo("z", {}, "P0D"), "search", "ai", now)).toBeNull();
  });

  it("truncates long descriptions", () => {
    const c = toCandidate(rawVideo("d", { description: "x".repeat(5000) }), "search", "ai", now)!;
    expect(c.description.length).toBe(1500);
  });
});

describe("pickQueries", () => {
  const topics = { a: ["a1", "a2"], b: ["b1", "b2", "b3"] };

  it("returns everything when under the cap", () => {
    expect(pickQueries(topics, 10, 0)).toHaveLength(5);
  });

  it("rotates through all queries across days", () => {
    const seen = new Set<string>();
    for (let day = 0; day < 5; day++) pickQueries(topics, 2, day).forEach((q) => seen.add(q.query));
    expect(seen.size).toBe(5);
    expect(pickQueries(topics, 2, 0)).toHaveLength(2);
  });
});
