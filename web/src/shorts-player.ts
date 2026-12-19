// One YouTube player for the whole Scroll mode, reused for every Short.
//
// iOS only lets a page start video after the person has tapped, and it remembers that permission
// per player. Creating a fresh player for each Short threw the permission away every time, so every
// Short needed its own tap. Now there's a single player: after your first tap, swiping just calls
// loadVideoById() on the same player, and iOS keeps playing (even with sound on).
//
// The player sits in a fixed layer behind the scrolling slides and ignores touches
// (pointer-events: none), so swipes go to the feed. Tapping a slide toggles play/pause instead.

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  loadVideoById(id: string): void;
  cueVideoById(id: string): void;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

const PLAYING = 1;
const ENDED = 0;

let apiReady: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  apiReady ??= new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.append(s);
  });
  return apiReady;
}

export class ShortsPlayer {
  private player: YTPlayer | null = null;
  private ready: Promise<void>;
  private current: string | null = null;
  private wantPlaying = true;
  private tapHint: HTMLButtonElement;
  private hintTimer = 0;

  constructor(private layer: HTMLElement, private soundOn: () => boolean) {
    const mount = document.createElement("div");
    layer.append(mount);
    this.tapHint = document.createElement("button");
    this.tapHint.className = "tap-play";
    this.tapHint.textContent = "▶";
    this.tapHint.setAttribute("aria-label", "Play");
    this.tapHint.hidden = true;
    this.tapHint.onclick = () => this.play();
    document.body.append(this.tapHint);

    this.ready = loadApi().then(
      (YT) =>
        new Promise<void>((resolve) => {
          this.player = new YT.Player(mount, {
            host: "https://www.youtube-nocookie.com",
            width: "100%",
            height: "100%",
            playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 0, mute: 1, origin: location.origin },
            events: {
              onReady: () => resolve(),
              onStateChange: (e: { data: number }) => {
                if (e.data === PLAYING) this.tapHint.hidden = true;
                if (e.data === ENDED && this.wantPlaying) this.player?.playVideo(); // loop the Short
              },
            },
          });
        }),
    );
  }

  /** Show this Short. Reuses the same player, so permission from an earlier tap carries over. */
  async show(id: string) {
    await this.ready;
    if (this.current === id) return;
    this.current = id;
    this.wantPlaying = true;
    this.applySound();
    this.player!.loadVideoById(id); // loads and starts playing
    clearTimeout(this.hintTimer);
    // If iOS blocked playback (no tap yet this session), offer one.
    this.hintTimer = window.setTimeout(() => {
      if (this.player!.getPlayerState() !== PLAYING) this.tapHint.hidden = false;
    }, 1500);
  }

  /** Called from a tap, which counts as a user gesture on iOS. */
  play() {
    if (!this.player) return;
    this.wantPlaying = true;
    this.applySound();
    this.player.playVideo();
  }

  toggle() {
    if (!this.player) return;
    if (this.player.getPlayerState() === PLAYING) {
      this.wantPlaying = false;
      this.player.pauseVideo();
    } else this.play();
  }

  stop() {
    this.wantPlaying = false;
    this.current = null;
    clearTimeout(this.hintTimer);
    this.tapHint.hidden = true;
    this.player?.pauseVideo();
  }

  applySound() {
    if (!this.player) return;
    if (this.soundOn()) this.player.unMute();
    else this.player.mute();
  }
}
