import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runFetch } from "../scripts/fetch.js";
import { YouTube } from "../scripts/lib/youtube.js";
import { rawVideo } from "./fixtures.js";

const now = new Date("2026-12-17T00:00:00Z");

/** A fake YouTube API: answers by endpoint and records every URL requested. */
function fakeFetch(calls: string[]) {
  return async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const endpoint = u.pathname.split("/").pop();
    let body: any = { items: [] };
    if (endpoint === "channels") {
      body = u.searchParams.get("forHandle") === "@missing" ? { items: [] }
        : { items: [{ id: "UC1", snippet: { title: "Chan" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] };
    } else if (endpoint === "playlistItems") {
      // Two pages of uploads: v1, v2 (newest), then the older v0 (published 2020).
      body = u.searchParams.get("pageToken") === "p2"
        ? { items: [{ contentDetails: { videoId: "v0" } }] }
        : { items: ["v1", "v2"].map((videoId) => ({ contentDetails: { videoId } })), nextPageToken: "p2" };
    } else if (endpoint === "search") {
      body = { items: ["v2", "v3"].map((videoId) => ({ id: { videoId } })) };
    } else if (endpoint === "videos") {
      const ids = u.searchParams.get("id")!.split(",");
      const old = new Set(["v0", "v3"]);
      body = { items: ids.map((id) => old.has(id) ? rawVideo(id, { publishedAt: "2020-01-01T00:00:00Z" }) : rawVideo(id)) };
    }
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  };
}

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "edu-feed-"));
  await mkdir(join(root, "config"));
  await writeFile(join(root, "config/channels.yaml"), "channels:\n  - { handle: '@good', topic: ai }\n  - { handle: '@missing', topic: ai }\n");
  await writeFile(join(root, "config/topics.yaml"), "maxSearchesPerRun: 1\ntopics:\n  ai: [q1, q2]\n");
});

const read = async (f: string) => JSON.parse(await readFile(join(root, "data", f), "utf8"));

describe("runFetch", () => {
  it("collects, dedupes, filters old videos and records what it has seen", async () => {
    const calls: string[] = [];
    const logs: string[] = [];
    const { fresh, unitsUsed } = await runFetch({ root, yt: new YouTube("k", fakeFetch(calls)), now, log: (m) => logs.push(m) });

    // v1, v2 + older v0 (backfill page) from the channel; v2 again + v3 from search (deduped).
    // v3 is too old for a search result, but old channel videos (v0) are kept.
    expect(fresh.map((c) => c.id).sort()).toEqual(["v0", "v1", "v2"]);
    expect(fresh.find((c) => c.id === "v2")!.source).toBe("channel"); // trusted channel wins over search
    expect(await read("seen.json")).toEqual(["v0", "v1", "v2", "v3"]);
    expect((await read("candidates.json")).map((c: any) => c.id).sort()).toEqual(["v0", "v1", "v2"]);
    expect(await read("backfill.json")).toEqual({ "@good": "done" }); // reached the end of the uploads
    expect(logs.some((l) => l.includes("channel not found: @missing"))).toBe(true);
    // 2 channel lookups + 2 playlist pages + 1 search (100) + 1 videos batch
    expect(unitsUsed).toBe(105);
  });

  it("skips seen videos and cached channels on the next run", async () => {
    await runFetch({ root, yt: new YouTube("k", fakeFetch([])), now, log: () => {} });
    const calls: string[] = [];
    const { fresh } = await runFetch({ root, yt: new YouTube("k", fakeFetch(calls)), now, log: () => {} });

    expect(fresh).toEqual([]);
    expect(calls.filter((u) => u.includes("forHandle=%40good"))).toHaveLength(0); // cached
    expect((await read("candidates.json"))).toHaveLength(3); // not duplicated
    // Backfill is done, so only the newest page is read again.
    expect(calls.filter((u) => u.includes("playlistItems"))).toHaveLength(1);
  });

  it("re-fetches a trusted channel's videos that were seen but never classified", async () => {
    // e.g. older runs saw these but dropped them for being too old.
    await mkdir(join(root, "data"));
    await writeFile(join(root, "data/seen.json"), JSON.stringify(["v0", "v1", "v2", "v3"]));
    await writeFile(join(root, "data/verdicts.json"), JSON.stringify({ v1: {} }));
    const { fresh } = await runFetch({ root, yt: new YouTube("k", fakeFetch([])), now, log: () => {} });

    expect(fresh.map((c) => c.id).sort()).toEqual(["v0", "v2"]); // v1 classified; v3 is a search result
  });
});
