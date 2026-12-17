/** Seconds at or below which a video counts as a Short (YouTube's API has no Shorts flag). */
export const SHORT_MAX_SECONDS = 180;

/** Parse a YouTube ISO 8601 duration such as "PT1H2M3S" or "P1DT2H" into seconds. */
export function parseDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) throw new Error(`Unrecognised duration: ${iso}`);
  const [, d, h, min, s] = m.map((v) => Number(v ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

export function isShort(seconds: number): boolean {
  return seconds > 0 && seconds <= SHORT_MAX_SECONDS;
}
