import { describe, expect, it } from "vitest";
import { defaultMode, embedUrl, formatDuration, itemsFor, topicLabel, topicsIn, type FeedItem } from "../web/src/feed.js";

const item = (id: string, isShort: boolean, topic = "ai"): FeedItem => ({
  id, url: "", title: id, channelTitle: "c", publishedAt: "2026-12-15T00:00:00Z", durationSeconds: isShort ? 40 : 600,
  isShort, thumbnail: "", verdict: { educational: true, score: 80, topic, reason: "r" },
});

describe("web feed helpers", () => {
  const feed = [item("s1", true), item("l1", false), item("s2", true, "fitness"), item("l2", false, "fitness")];

  it("splits Shorts and long form by mode, with an optional topic filter", () => {
    expect(itemsFor("scroll", feed).map((i) => i.id)).toEqual(["s1", "s2"]);
    expect(itemsFor("watch", feed).map((i) => i.id)).toEqual(["l1", "l2"]);
    expect(itemsFor("watch", feed, "fitness").map((i) => i.id)).toEqual(["l2"]);
  });

  it("defaults to Scroll on phones and Watch on laptops, but remembers a choice", () => {
    expect(defaultMode(390, null)).toBe("scroll");
    expect(defaultMode(1440, null)).toBe("watch");
    expect(defaultMode(1440, "scroll")).toBe("scroll");
    expect(defaultMode(390, "junk")).toBe("scroll");
  });

  it("formats durations", () => {
    expect(formatDuration(45)).toBe("0:45");
    expect(formatDuration(605)).toBe("10:05");
    expect(formatDuration(3723)).toBe("1:02:03");
  });

  it("lists topics most common first", () => {
    expect(topicsIn([item("a", true, "x"), item("b", true, "y"), item("c", true, "y")])).toEqual(["y", "x"]);
  });

  it("builds a privacy-friendly embed URL that loops when autoplaying", () => {
    const u = embedUrl("abc", { autoplay: true, loop: true });
    expect(u).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc\?/);
    expect(u).toContain("autoplay=1");
    expect(u).toContain("playlist=abc");
  });

  it("labels topics nicely", () => {
    expect(topicLabel("ai")).toBe("AI");
    expect(topicLabel("fitness")).toBe("Fitness");
  });

  it("builds a muted, scriptable embed for Shorts (needed for iPhone autoplay)", () => {
    const u = new URL(embedUrl("abc", { autoplay: true, mute: true, jsApi: true, origin: "https://bobeic.github.io" }));
    expect(u.searchParams.get("mute")).toBe("1");
    expect(u.searchParams.get("autoplay")).toBe("1");
    expect(u.searchParams.get("enablejsapi")).toBe("1");
    expect(u.searchParams.get("origin")).toBe("https://bobeic.github.io");
  });
});

import { AWAY_LIMIT_MS, isNewer, resumeAction } from "../web/src/update.js";
describe("update check", () => {
  it("only reloads for a different deployed build", () => {
    expect(isNewer("b2", "b1")).toBe(true);
    expect(isNewer("b1", "b1")).toBe(false);
    expect(isNewer(undefined, "b1")).toBe(false);
  });
});

describe("resumeAction", () => {
  const brief = 5 * 60 * 1000;
  it("does nothing when nothing changed", () => {
    expect(resumeAction(AWAY_LIMIT_MS * 3, false, false)).toBe("none");
  });
  it("only offers the update after a brief trip away, so a video isn't interrupted", () => {
    expect(resumeAction(brief, true, false)).toBe("offer");
    expect(resumeAction(brief, false, true)).toBe("offer");
  });
  it("updates by itself after a long time away", () => {
    expect(resumeAction(AWAY_LIMIT_MS, true, true)).toBe("reload");
    expect(resumeAction(AWAY_LIMIT_MS, false, true)).toBe("refresh-feed");
  });
});
