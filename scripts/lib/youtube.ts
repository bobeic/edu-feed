// Thin wrapper around the YouTube Data API v3. Only the endpoints we need, with quota costs noted.
// `fetchFn` is injectable so tests can run without the network.

const API = "https://www.googleapis.com/youtube/v3";

export type FetchFn = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

export interface ChannelInfo {
  id: string;
  title: string;
  uploadsPlaylistId: string;
}

export interface RawVideo {
  id: string;
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    tags?: string[];
    liveBroadcastContent?: string;
    defaultAudioLanguage?: string;
    thumbnails: Record<string, { url: string; width?: number; height?: number }>;
  };
  contentDetails: { duration: string };
  statistics?: { viewCount?: string };
}

export class YouTube {
  /** Quota units spent by this client so far. */
  unitsUsed = 0;

  constructor(private apiKey: string, private fetchFn: FetchFn = fetch) {}

  private async get(endpoint: string, params: Record<string, string>, cost: number): Promise<any> {
    const qs = new URLSearchParams({ ...params, key: this.apiKey });
    const res = await this.fetchFn(`${API}/${endpoint}?${qs}`);
    this.unitsUsed += cost;
    if (!res.ok) throw new Error(`YouTube ${endpoint} failed (${res.status}): ${await res.text()}`);
    return res.json();
  }

  /** channels.list by @handle. Cost: 1 unit. Returns null if the handle doesn't exist. */
  async channelByHandle(handle: string): Promise<ChannelInfo | null> {
    const data = await this.get("channels", { part: "snippet,contentDetails", forHandle: handle }, 1);
    const item = data.items?.[0];
    if (!item) return null;
    return {
      id: item.id,
      title: item.snippet.title,
      uploadsPlaylistId: item.contentDetails.relatedPlaylists.uploads,
    };
  }

  /** One page (up to 50) of a channel's uploads playlist, newest first. Cost: 1 unit.
   *  Pass the returned `nextPageToken` to walk further back through the channel's history. */
  async uploadsPage(playlistId: string, pageToken?: string): Promise<{ ids: string[]; nextPageToken?: string }> {
    const params: Record<string, string> = { part: "contentDetails", playlistId, maxResults: "50" };
    if (pageToken) params.pageToken = pageToken;
    const data = await this.get("playlistItems", params, 1);
    return { ids: (data.items ?? []).map((i: any) => i.contentDetails.videoId), nextPageToken: data.nextPageToken };
  }

  /** search.list for videos. Cost: 100 units, so use sparingly. */
  async search(query: string, publishedAfter: Date, max = 10): Promise<string[]> {
    const data = await this.get(
      "search",
      {
        part: "id",
        type: "video",
        q: query,
        maxResults: String(max),
        publishedAfter: publishedAfter.toISOString(),
        relevanceLanguage: "en",
        safeSearch: "moderate",
      },
      100,
    );
    return (data.items ?? []).map((i: any) => i.id.videoId).filter(Boolean);
  }

  /** videos.list with full details, batched 50 ids per call. Cost: 1 unit per batch. */
  async videos(ids: string[]): Promise<RawVideo[]> {
    const out: RawVideo[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      const data = await this.get("videos", { part: "snippet,contentDetails,statistics", id: batch.join(",") }, 1);
      out.push(...(data.items ?? []));
    }
    return out;
  }
}
