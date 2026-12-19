import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runImportFeedback, type IssueApi } from "../scripts/import-feedback.js";
import { examplesFrom, mergeVotes, parseVotes, type Vote } from "../scripts/lib/feedback.js";
import { issueUrl } from "../web/src/votes.js";
import { candidate, verdict } from "./fixtures.js";

const vote = (id: string, v: "up" | "down", at = "2026-12-17T10:00:00Z"): Vote => ({ id, vote: v, title: `T ${id}`, channelTitle: "C", at });

describe("parseVotes", () => {
  it("round-trips what the app puts in an issue", () => {
    const url = new URL(issueUrl([vote("a", "up"), vote("b", "down")]));
    expect(url.searchParams.get("labels")).toBe("feedback");
    expect(parseVotes(url.searchParams.get("body")!).map((v) => v.id)).toEqual(["a", "b"]);
  });

  it("ignores issues that aren't from the app, and junk", () => {
    expect(parseVotes("just a bug report")).toEqual([]);
    expect(parseVotes("<!-- edu-feed-votes -->\n```json\nnot json```")).toEqual([]);
    expect(parseVotes('<!-- edu-feed-votes -->\n```json\n[{"id":1,"vote":"meh"}]```')).toEqual([]);
  });
});

describe("mergeVotes / examplesFrom", () => {
  it("keeps the latest vote per video", () => {
    const merged = mergeVotes({ a: vote("a", "up", "2026-12-01T00:00:00Z") }, [vote("a", "down", "2026-12-02T00:00:00Z")]);
    expect(merged.a.vote).toBe("down");
    expect(mergeVotes(merged, [vote("a", "up", "2026-11-01T00:00:00Z")]).a.vote).toBe("down");
  });

  it("balances 👍 and 👎 examples, newest first", () => {
    const votes = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`v${i}`, vote(`v${i}`, i < 35 ? "up" : "down", `2026-12-${String(i % 28 + 1).padStart(2, "0")}T00:00:00Z`)]),
    );
    const ex = examplesFrom(votes, 10);
    expect(ex.filter((e) => e.vote === "up")).toHaveLength(5);
    expect(ex.filter((e) => e.vote === "down")).toHaveLength(5);
  });
});

describe("runImportFeedback", () => {
  it("saves votes, drops 👎 videos from the feed, then closes the issues", async () => {
    const root = await mkdtemp(join(tmpdir(), "edu-feed-"));
    await mkdir(join(root, "data"));
    const item = (id: string) => ({ ...candidate(id), verdict: verdict(id) });
    await writeFile(join(root, "data/feed.json"), JSON.stringify([item("a"), item("b")]));
    const body = new URL(issueUrl([vote("a", "down"), vote("b", "up")])).searchParams.get("body")!;
    const closed: number[] = [];
    const api: IssueApi = { listFeedbackIssues: async () => [{ number: 7, body }], close: async (n) => { closed.push(n); } };

    const { removed } = await runImportFeedback(root, api, () => {});
    expect(removed).toBe(1);
    expect(closed).toEqual([7]);
    const feed = JSON.parse(await readFile(join(root, "data/feed.json"), "utf8"));
    expect(feed.map((i: any) => i.id)).toEqual(["b"]);
    const saved = JSON.parse(await readFile(join(root, "data/feedback.json"), "utf8"));
    expect(Object.keys(saved).sort()).toEqual(["a", "b"]);
  });
});
