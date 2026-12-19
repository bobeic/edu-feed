// Keeps the installed app fresh without a reload button.
// Each build writes version.json; when the app comes back to the foreground we compare it with the
// version this page was built as, and reload if a newer one is deployed. We also refetch the feed.

declare const __BUILD_ID__: string;

export function isNewer(deployed: string | undefined, current: string): boolean {
  return !!deployed && deployed !== current;
}

export function startUpdateChecks(refreshFeed: () => void) {
  let last = 0;
  const check = async () => {
    if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
    last = Date.now();
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      const { build } = await res.json();
      if (isNewer(build, __BUILD_ID__)) {
        location.replace(`${location.pathname}?v=${build}`); // query string busts the cached page
        return;
      }
    } catch {
      /* offline: keep what we have */
    }
    refreshFeed();
  };
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", check);
}
