// Shorts playback via YouTube's official IFrame Player API.
//
// Why not just `?autoplay=1` on the embed URL? iOS (especially a home-screen web app) often ignores it.
// The API lets us wait until the player says it's ready, then mute + call playVideo(), which iOS allows
// for muted video. If playback still hasn't started shortly after, we show a big "tap to play" button:
// a tap is a user gesture, which iOS always accepts.

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
  PlayerState: { PLAYING: number };
}
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

let apiReady: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (!apiReady) {
    apiReady = new Promise((resolve) => {
      if (window.YT?.Player) return resolve(window.YT);
      window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.append(s);
    });
  }
  return apiReady;
}

const PLAYING = 1;
const players = new Set<ShortPlayer>();

export class ShortPlayer {
  private player: YTPlayer | null = null;
  private destroyed = false;
  private tapButton: HTMLButtonElement;

  constructor(private container: HTMLElement, videoId: string, private soundOn: () => boolean) {
    const mount = document.createElement("div");
    container.append(mount);
    this.tapButton = document.createElement("button");
    this.tapButton.className = "tap-play";
    this.tapButton.textContent = "▶";
    this.tapButton.setAttribute("aria-label", "Play");
    this.tapButton.hidden = true;
    this.tapButton.onclick = () => this.play();
    container.append(this.tapButton);
    players.add(this);

    loadApi().then((YT) => {
      if (this.destroyed) return;
      this.player = new YT.Player(mount, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        width: "100%",
        height: "100%",
        playerVars: { autoplay: 1, mute: 1, playsinline: 1, loop: 1, playlist: videoId, rel: 0, modestbranding: 1, origin: location.origin },
        events: {
          onReady: () => {
            this.play();
            // If iOS still blocked it, offer a tap.
            setTimeout(() => { if (!this.destroyed && this.player?.getPlayerState() !== PLAYING) this.tapButton.hidden = false; }, 1500);
          },
          onStateChange: (e: { data: number }) => { if (e.data === PLAYING) this.tapButton.hidden = true; },
        },
      });
    });
  }

  play() {
    if (!this.player) return;
    this.player.mute(); // muted start is what mobile browsers allow
    this.player.playVideo();
    if (this.soundOn()) this.player.unMute();
  }

  setSound(on: boolean) {
    if (!this.player) return;
    if (on) this.player.unMute();
    else this.player.mute();
  }

  destroy() {
    this.destroyed = true;
    players.delete(this);
    this.player?.destroy();
    this.container.replaceChildren();
  }

  static setSoundAll(on: boolean) {
    players.forEach((p) => p.setSound(on));
  }
}
