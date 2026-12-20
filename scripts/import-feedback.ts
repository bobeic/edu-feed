// Step 0 of the nightly pipeline: import 👍/👎 votes sent from the app as GitHub issues.
//
//   open issues carrying the edu-feed-votes marker ─▶ data/feedback.json ─▶ issues closed
//
// 👎'd videos are also removed from data/feed.json straight away, so they vanish on every device.
// Runs in GitHub Actions with GITHUB_TOKEN + GITHUB_REPOSITORY (both provided automatically).

import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isVotesIssue, mergeVotes, parseVotes, type Vote } from "./lib/feedback.js";
import type { FeedItem } from "./lib/feed.js";
import { readJson, writeJson } from "./lib/store.js";

export interface Issue { number: number; body: string | null }
export interface IssueApi {
  listFeedbackIssues(): Promise<Issue[]>;
  close(number: number): Promise<void>;
}

export function githubIssues(repo: string, token: string, fetchFn = fetch): IssueApi {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const api = `https://api.github.com/repos/${repo}/issues`;
  return {
    async listFeedbackIssues() {
      // Match on the marker in the body, not only the label: the app's auto-send uses a key that
      // may not be allowed to set labels. Issues without the marker are left alone.
      const res = await fetchFn(`${api}?state=open&per_page=100`, { headers });
      if (!res.ok) throw new Error(`Listing issues failed (${res.status}): ${await res.text()}`);
      return ((await res.json()) as Issue[]).filter((i) => isVotesIssue(i.body ?? ""));
    },
    async close(number) {
      const res = await fetchFn(`${api}/${number}`, { method: "PATCH", headers, body: JSON.stringify({ state: "closed", state_reason: "completed" }) });
      if (!res.ok) throw new Error(`Closing issue #${number} failed (${res.status})`);
    },
  };
}

export async function runImportFeedback(root: string, api: IssueApi, log = console.log) {
  const votesPath = join(root, "data/feedback.json");
  const feedPath = join(root, "data/feed.json");
  let votes = await readJson<Record<string, Vote>>(votesPath, {});

  const issues = await api.listFeedbackIssues();
  let count = 0;
  for (const issue of issues) {
    const incoming = parseVotes(issue.body ?? "");
    votes = mergeVotes(votes, incoming);
    count += incoming.length;
  }
  await writeJson(votesPath, votes);

  const feed = await readJson<FeedItem[]>(feedPath, []);
  const kept = feed.filter((i) => votes[i.id]?.vote !== "down");
  await writeJson(feedPath, kept);

  for (const issue of issues) await api.close(issue.number); // only after the votes are saved
  log(`✓ Imported ${count} votes from ${issues.length} issue(s). ${feed.length - kept.length} 👎 video(s) removed from the feed.`);
  return { votes, removed: feed.length - kept.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
  if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) {
    console.log("No GITHUB_TOKEN/GITHUB_REPOSITORY (not in Actions?): skipping feedback import.");
  } else {
    const root = fileURLToPath(new URL("..", import.meta.url));
    runImportFeedback(root, githubIssues(GITHUB_REPOSITORY, GITHUB_TOKEN)).catch((e) => { console.error(e); process.exit(1); });
  }
}
