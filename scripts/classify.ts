// Step 2 of the nightly pipeline: ask Claude which candidates are educational.
//
//   data/candidates.json ─▶ Claude (in batches) ─▶ data/verdicts.json (cache, every verdict ever)
//                                               └▶ data/feed.json     (only the ones that pass)
//
// A video is never sent to Claude twice: verdicts.json is checked first.
// Run with: npm run classify   (needs ANTHROPIC_API_KEY in .env or the environment)

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Candidate } from "./lib/candidates.js";
import { claudeClassifier, type Classifier, type Verdict } from "./lib/classifier.js";
import { mergeFeed, passes, type ClassifierConfig, type FeedItem } from "./lib/feed.js";
import { examplesFrom, type Vote } from "./lib/feedback.js";
import type { FeedbackExample } from "./lib/prompt.js";
import { readJson, writeJson } from "./lib/store.js";

export interface ClassifyOptions {
  root: string;
  classifier?: Classifier;
  examples?: FeedbackExample[];
  now?: Date;
  log?: (msg: string) => void;
}

export async function loadConfig(root: string): Promise<ClassifierConfig> {
  return parse(await readFile(join(root, "config/classifier.yaml"), "utf8")) as ClassifierConfig;
}

export async function runClassify(opts: ClassifyOptions) {
  const { root, now = new Date(), log = console.log } = opts;
  const cfg = await loadConfig(root);
  // Your recent 👍/👎 votes become examples in the prompt, so Claude learns your taste.
  const examples = opts.examples ?? examplesFrom(await readJson<Record<string, Vote>>(join(root, "data/feedback.json"), {}));
  const classifier = opts.classifier ?? claudeClassifier(cfg.model);

  const candidatesPath = join(root, "data/candidates.json");
  const verdictsPath = join(root, "data/verdicts.json");
  const feedPath = join(root, "data/feed.json");
  const candidates = await readJson<Candidate[]>(candidatesPath, []);
  const verdicts = await readJson<Record<string, Verdict>>(verdictsPath, {});
  const feed = await readJson<FeedItem[]>(feedPath, []);

  const todo = candidates.filter((c) => !verdicts[c.id]);
  for (let i = 0; i < todo.length; i += cfg.batchSize) {
    const batch = todo.slice(i, i + cfg.batchSize);
    const ids = new Set(batch.map((c) => c.id));
    for (const v of await classifier(batch, examples)) {
      if (ids.has(v.id)) verdicts[v.id] = v; // ignore ids Claude made up
    }
    await writeJson(verdictsPath, verdicts); // save as we go, so a crash doesn't waste paid calls
    log(`  classified ${Math.min(i + cfg.batchSize, todo.length)}/${todo.length}`);
  }

  const added: FeedItem[] = [];
  const leftover: Candidate[] = [];
  for (const c of candidates) {
    const v = verdicts[c.id];
    if (!v) { leftover.push(c); continue; } // no verdict (e.g. API hiccup): retry next run
    if (passes(c, v, cfg)) added.push({ ...c, verdict: v });
  }

  const newFeed = mergeFeed(feed, added, cfg.feedMaxAgeDays, now);
  await writeJson(feedPath, newFeed);
  await writeJson(candidatesPath, leftover);

  log(`✓ ${added.length} of ${candidates.length - leftover.length} candidates passed. Feed now has ${newFeed.length} videos.`);
  return { added, feed: newFeed, leftover };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  runClassify({ root }).catch((e) => { console.error(e); process.exit(1); });
}
