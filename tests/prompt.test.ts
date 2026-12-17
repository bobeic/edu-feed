import { describe, expect, it } from "vitest";
import { buildUserPrompt, SYSTEM_PROMPT } from "../scripts/lib/prompt.js";
import { candidate } from "./fixtures.js";

describe("prompt", () => {
  it("system prompt carries the spec's rules", () => {
    expect(SYSTEM_PROMPT).toContain("Gaming GUIDES");
    expect(SYSTEM_PROMPT).toContain("Gameplay highlights");
  });

  it("lists every video with its id, and marks Shorts", () => {
    const p = buildUserPrompt([candidate("a"), candidate("b", { isShort: true, durationSeconds: 45 })]);
    expect(p).toContain("id: a");
    expect(p).toContain("id: b");
    expect(p).toContain("45s (Short)");
    expect(p).toContain("10 min");
    expect(p).not.toContain("recent votes");
  });

  it("includes feedback examples when given", () => {
    const p = buildUserPrompt([candidate("a")], [{ title: "Great one", channelTitle: "C", vote: "up" }]);
    expect(p).toContain("👍 Great one (C)");
  });
});
