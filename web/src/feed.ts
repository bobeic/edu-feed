// Pure helpers for the app (no DOM), so they can be unit tested.

export interface Verdict { educational: boolean; score: number; topic: string; reason: string }
export interface FeedItem {
  id: string;
  url: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  durationSeconds: number;
  isShort: boolean;
  thumbnail: string;
  verdict: Verdict;
}

export type Mode = "scroll" | "watch";

/** Scroll mode = Shorts, Watch mode = long form. */
export function itemsFor(mode: Mode, feed: FeedItem[], topic: string | null = null): FeedItem[] {
  return feed.filter((i) => i.isShort === (mode === "scroll") && (!topic || i.verdict.topic === topic));
}

/** Phones start in Scroll mode, laptops in Watch mode, unless the user picked one before. */
export function defaultMode(viewportWidth: number, saved: string | null): Mode {
  if (saved === "scroll" || saved === "watch") return saved;
  return viewportWidth < 768 ? "scroll" : "watch";
}

export function formatDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Topics present in a list, most common first. */
export function topicsIn(items: FeedItem[]): string[] {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.verdict.topic, (counts.get(i.verdict.topic) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export function embedUrl(
  id: string,
  opts: { autoplay?: boolean; mute?: boolean; loop?: boolean; jsApi?: boolean; origin?: string } = {},
): string {
  const p = new URLSearchParams({ playsinline: "1", rel: "0", modestbranding: "1" });
  if (opts.autoplay) p.set("autoplay", "1");
  if (opts.mute) p.set("mute", "1");
  if (opts.jsApi) p.set("enablejsapi", "1"); // lets the page send it commands (mute/unmute)
  if (opts.origin) p.set("origin", opts.origin);
  if (opts.loop) { p.set("loop", "1"); p.set("playlist", id); }
  return `https://www.youtube-nocookie.com/embed/${id}?${p}`;
}

/** Display name for a topic label ("ai" -> "AI", "fitness" -> "Fitness"). */
export function topicLabel(t: string): string {
  return t.length <= 2 ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1);
}

/** A message for a YouTube embed made with enablejsapi=1 (sent with iframe.contentWindow.postMessage). */
export function playerCommand(func: "mute" | "unMute" | "playVideo" | "pauseVideo"): string {
  return JSON.stringify({ event: "command", func, args: [] });
}
