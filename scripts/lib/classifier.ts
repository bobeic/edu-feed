import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Candidate } from "./candidates.js";
import { SYSTEM_PROMPT, buildUserPrompt, type FeedbackExample } from "./prompt.js";

export const Verdict = z.object({
  id: z.string(),
  educational: z.boolean(),
  score: z.number().int().min(0).max(100),
  topic: z.string(),
  reason: z.string(),
});
export type Verdict = z.infer<typeof Verdict>;

const BatchResult = z.object({ results: z.array(Verdict) });

/** Anything that can judge a batch of videos. Tests pass a fake; the real one calls Claude. */
export type Classifier = (videos: Candidate[], examples: FeedbackExample[]) => Promise<Verdict[]>;

// .trim(): a key pasted into GitHub secrets often picks up a trailing newline, which breaks the auth header.
const defaultClient = () => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim() });

export function claudeClassifier(model: string, client = defaultClient()): Classifier {
  return async (videos, examples) => {
    const response = await client.messages.parse({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: zodOutputFormat(BatchResult) },
      messages: [{ role: "user", content: buildUserPrompt(videos, examples) }],
    });
    if (response.stop_reason === "refusal") {
      console.warn(`⚠ Claude declined a batch (${response.stop_details?.category ?? "no category"}); skipping it.`);
      return [];
    }
    return response.parsed_output?.results ?? [];
  };
}
