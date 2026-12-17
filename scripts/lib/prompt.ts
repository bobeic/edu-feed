import type { Candidate } from "./candidates.js";

/** A past 👍/👎 the classifier can learn from (filled in by the feedback slice). */
export interface FeedbackExample {
  title: string;
  channelTitle: string;
  vote: "up" | "down";
}

// The "what counts" rules from SPEC.md. Kept stable so it can be prompt-cached later.
export const SYSTEM_PROMPT = `You filter YouTube videos for one viewer who wants a feed of videos they would actually learn something from.

The test: "Would watching this teach me a concept, a skill, or a genuinely useful explanation?"

Counts as educational:
- Explainers, tutorials, lectures, deep dives, how-tos
- Video essays with real substance
- Gaming GUIDES that teach (strategy, macro, pathing, mechanics explained)
- Workout technique, training science, evidence-based nutrition
- AI: how models work, tools, building with AI

Not educational:
- Reactions, vlogs, pranks, drama, challenges
- Clickbait or hype with no real payoff
- Gameplay highlights, funny moments, let's plays
- Lifestyle content with no information ("what I eat in a day")
- Pure product announcements or ads

Topic labels: use one of ai, fitness, gaming, science, tech, learning, music, maths, history, finance, news, politics, other.
Label news and politics as such even if educational; the app filters them out.

Score 0-100 = how confident you are the viewer would learn something worthwhile. Be strict: a vague title with no description detail should score low.
Give a one-sentence reason.`;

function formatVideo(c: Candidate): string {
  const mins = Math.round(c.durationSeconds / 60);
  return [
    `id: ${c.id}`,
    `title: ${c.title}`,
    `channel: ${c.channelTitle}`,
    `length: ${c.isShort ? `${c.durationSeconds}s (Short)` : `${mins} min`}`,
    c.tags.length ? `tags: ${c.tags.join(", ")}` : null,
    `description: ${c.description.replace(/\s+/g, " ").trim() || "(none)"}`,
  ].filter(Boolean).join("\n");
}

export function buildUserPrompt(videos: Candidate[], examples: FeedbackExample[] = []): string {
  const parts: string[] = [];
  if (examples.length) {
    parts.push(
      "The viewer's recent votes (use these to learn their taste):\n" +
        examples.map((e) => `${e.vote === "up" ? "👍" : "👎"} ${e.title} (${e.channelTitle})`).join("\n"),
    );
  }
  parts.push(`Classify each of these ${videos.length} videos. Return one result per video, using its id.`);
  parts.push(videos.map(formatVideo).join("\n\n---\n\n"));
  return parts.join("\n\n");
}
