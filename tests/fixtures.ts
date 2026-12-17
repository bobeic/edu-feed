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
