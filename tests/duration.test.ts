import { describe, expect, it } from "vitest";
import { isShort, parseDuration } from "../scripts/lib/duration.js";

describe("parseDuration", () => {
  it.each([
    ["PT45S", 45],
    ["PT3M", 180],
    ["PT1H2M3S", 3723],
    ["P1DT1S", 86401],
    ["P0D", 0],
  ])("%s -> %i", (iso, s) => expect(parseDuration(iso)).toBe(s));

  it("throws on junk", () => expect(() => parseDuration("1:23")).toThrow());
});

describe("isShort", () => {
  it("is true up to and including 180 s", () => {
    expect(isShort(59)).toBe(true);
    expect(isShort(180)).toBe(true);
    expect(isShort(181)).toBe(false);
    expect(isShort(0)).toBe(false);
  });
});
