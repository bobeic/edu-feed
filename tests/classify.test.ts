import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runClassify } from "../scripts/classify.js";
import type { Classifier } from "../scripts/lib/classifier.js";
import { candidate, verdict } from "./fixtures.js";

const now = new Date("2026-12-17T00:00:00Z");
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "edu-feed-"));
  await mkdir(join(root, "config"));
  await mkdir(join(root, "data"));
  await writeFile(join(root, "config/classifier.yaml"),
    "model: m\nbatchSize: 2\nminScore: 65\nminScoreTrusted: 50\nexcludedTopics: [news]\nfeedMaxAgeDays: 30\n");
});

const write = (f: string, d: unknown) => writeFile(join(root, "data", f), JSON.stringify(d));
const read = async (f: string) => JSON.parse(await readFile(join(root, "data", f), "utf8"));

/** Fake Claude: "edu" in the title = educational. Records every batch it was sent. */
function fake(batches: string[][]): Classifier {
  return async (videos) => {
    batches.push(videos.map((v) => v.id));
    return videos.map((v) => verdict(v.id, { educational: v.title.includes("edu") }));
  };
}

describe("runClassify", () => {
  it("batches, builds the feed and empties the queue", async () => {
    await write("candidates.json", [candidate("a", { title: "edu a" }), candidate("b", { title: "vlog" }), candidate("c", { title: "edu c" })]);
    const batches: string[][] = [];
    const { added } = await runClassify({ root, classifier: fake(batches), now, log: () => {} });

    expect(batches).toEqual([["a", "b"], ["c"]]);
    expect(added.map((i) => i.id).sort()).toEqual(["a", "c"]);
    expect((await read("feed.json")).map((i: any) => i.id).sort()).toEqual(["a", "c"]);
    expect(Object.keys(await read("verdicts.json")).sort()).toEqual(["a", "b", "c"]);
    expect(await read("candidates.json")).toEqual([]);
  });

  it("never sends a cached video to Claude again", async () => {
    await write("verdicts.json", { a: verdict("a") });
    await write("candidates.json", [candidate("a"), candidate("b", { title: "edu b" })]);
    const batches: string[][] = [];
    await runClassify({ root, classifier: fake(batches), now, log: () => {} });
    expect(batches).toEqual([["b"]]);
  });

  it("keeps videos without a verdict for the next run and ignores made-up ids", async () => {
    await write("candidates.json", [candidate("a"), candidate("b")]);
    const flaky: Classifier = async () => [verdict("a"), verdict("zzz")];
    const { leftover } = await runClassify({ root, classifier: flaky, now, log: () => {} });
    expect(leftover.map((c) => c.id)).toEqual(["b"]);
    expect(Object.keys(await read("verdicts.json"))).toEqual(["a"]);
  });
});
