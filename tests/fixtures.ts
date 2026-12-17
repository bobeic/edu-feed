import type { RawVideo } from "../scripts/lib/youtube.js";

/** A minimal videos.list item for tests. */
export function rawVideo(id: string, over: Partial<RawVideo["snippet"]> = {}, duration = "PT10M"): RawVideo {
  return {
    id,
    snippet: {
      title: `Video ${id}`,
      description: "desc",
      channelId: "UC1",
      channelTitle: "Chan",
      publishedAt: "2026-12-15T00:00:00Z",
      liveBroadcastContent: "none",
      thumbnails: { high: { url: `https://i.ytimg.com/${id}.jpg` } },
      ...over,
    },
    contentDetails: { duration },
    statistics: { viewCount: "1234" },
  };
}

import type { Candidate } from "../scripts/lib/candidates.js";
import type { Verdict } from "../scripts/lib/classifier.js";

export function candidate(id: string, over: Partial<Candidate> = {}): Candidate {
  return {
    id, url: `https://www.youtube.com/watch?v=${id}`, title: `Video ${id}`, description: "desc",
    channelId: "UC1", channelTitle: "Chan", publishedAt: "2026-12-15T00:00:00Z", durationSeconds: 600,
    isShort: false, tags: [], thumbnail: "", viewCount: 0, source: "search", topicHint: "ai",
    fetchedAt: "2026-12-17T00:00:00Z", ...over,
  };
}

export function verdict(id: string, over: Partial<Verdict> = {}): Verdict {
  return { id, educational: true, score: 80, topic: "ai", reason: "teaches", ...over };
}
