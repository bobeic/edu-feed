// Keeps the installed app fresh without a reload button, without interrupting what you're watching.
// Each build writes version.json. When the app comes back to the foreground we check it (and the
// feed). If you were away a while, we apply the update straight away. If you only popped out briefly
// (e.g. mid-video), we leave the page alone and show an "update" pill you can tap when ready.

declare const __BUILD_ID__: string;

/** Away at least this long and we update without asking (you're unlikely to be mid-video). */
export const AWAY_LIMIT_MS = 60 * 60 * 1000;

export function isNewer(deployed: string | undefined, current: string): boolean {
  return !!deployed && deployed !== current;
}

export type ResumeAction = "none" | "reload" | "refresh-feed" | "offer";

/** What to do when the app is reopened, given how long it was hidden and what changed. */
export function resumeAction(awayMs: number, newBuild: boolean, newFeed: boolean): ResumeAction {
  if (!newBuild && !newFeed) return "none";
  if (awayMs < AWAY_LIMIT_MS) return "offer";
  return newBuild ? "reload" : "refresh-feed";
}

export interface UpdateHooks {
  /** Fetch the feed; resolves true if it differs from what's shown (and keeps it ready to apply). */
  checkFeed: () => Promise<boolean>;
  /** Show the feed that checkFeed found. */
  applyFeed: () => void;
  /** Show or hide the "update" pill. Its tap handler should call the function passed in. */
  offer: (apply: (() => void) | null) => void;
}

export function startUpdateChecks(hooks: UpdateHooks) {
  let hiddenAt = Date.now();
  let lastCheck = 0;
  const reload = (build: string) => location.replace(`${location.pathname}?v=${build}`); // query busts the cached page

  const check = async () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (Date.now() - lastCheck < 30_000) return;
    lastCheck = Date.now();
    const away = Date.now() - hiddenAt;

    let build = "";
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      build = (await res.json()).build;
    } catch {
      /* offline: keep what we have */
    }
    const newBuild = isNewer(build, __BUILD_ID__);
    const newFeed = await hooks.checkFeed();

    switch (resumeAction(away, newBuild, newFeed)) {
      case "reload": return reload(build);
      case "refresh-feed": return hooks.applyFeed();
      case "offer": return hooks.offer(() => (newBuild ? reload(build) : (hooks.applyFeed(), hooks.offer(null))));
    }
  };
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", check);
}
