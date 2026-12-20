import "./style.css";
import { defaultMode, embedUrl, formatDuration, itemsFor, topicLabel, topicsIn, type FeedItem, type Mode } from "./feed.js";
import * as votes from "./votes.js";
import { ShortsPlayer } from "./shorts-player.js";
import { startUpdateChecks } from "./update.js";

const app = document.getElementById("app")!;
const player = document.getElementById("player") as HTMLDialogElement;
const modeButtons = document.querySelectorAll<HTMLButtonElement>(".modes button");

let feed: FeedItem[] = [];
let mode: Mode = defaultMode(window.innerWidth, localStorage.getItem("mode"));
let topic: string | null = null;
let state = votes.load(localStorage);
const syncButton = document.getElementById("sync") as HTMLButtonElement;

function setState(next: votes.State) {
  state = next;
  votes.save(localStorage, state);
  updateSync();
}

// Votes send themselves to GitHub using a key saved on this device (set up once via the dialog).
// Without a key, the header button opens that setup instead.
const KEY_STORE = "github-key";
const keyDialog = document.getElementById("key-dialog") as HTMLDialogElement;
const keyInput = keyDialog.querySelector("input")!;
let sendFailed = false;
let sendTimer: number | undefined;

function updateSync() {
  const n = votes.unsynced(state).length;
  const hasKey = !!localStorage.getItem(KEY_STORE);
  syncButton.hidden = n === 0 || (hasKey && !sendFailed);
  syncButton.textContent = hasKey ? "⚠ Votes not sent, retry" : `Auto-send votes (${n})`;
}

/** Send all unsent votes now (if a key is saved). */
async function sendNow() {
  clearTimeout(sendTimer);
  const key = localStorage.getItem(KEY_STORE);
  const pending = votes.unsynced(state);
  if (!key || pending.length === 0) return;
  try {
    sendFailed = !(await votes.sendVotes(key, pending));
  } catch {
    sendFailed = true; // offline: retried on the next vote or when the app is closed
  }
  if (!sendFailed) setState(votes.markSynced(state, pending.map((v) => v.id)));
  else updateSync();
}

/** Batch votes made close together into one issue: send a few seconds after the last tap. */
function scheduleSend() {
  clearTimeout(sendTimer);
  sendTimer = window.setTimeout(sendNow, 5000);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") sendNow(); });

syncButton.onclick = () => {
  if (localStorage.getItem(KEY_STORE)) { sendFailed = false; sendNow(); return; }
  keyInput.value = "";
  keyDialog.showModal();
};
keyDialog.querySelector<HTMLButtonElement>(".save")!.onclick = async () => {
  const key = keyInput.value.trim();
  if (!key) return;
  localStorage.setItem(KEY_STORE, key);
  keyDialog.close();
  sendFailed = false;
  await sendNow();
};
keyDialog.querySelector<HTMLButtonElement>(".manual")!.onclick = () => {
  const pending = votes.unsynced(state);
  window.open(votes.issueUrl(pending), "_blank", "noopener");
  setState(votes.markSynced(state, pending.map((v) => v.id)));
  keyDialog.close();
};
keyDialog.querySelector<HTMLButtonElement>(".cancel")!.onclick = () => keyDialog.close();

/** Tiny element helper. Text always goes through textContent, so titles can't inject HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Shorts start muted (the only way phones allow autoplay); the remembered 🔊 button unmutes them.
let soundOn = localStorage.getItem("sound") === "on";

// The single shared Shorts player, created the first time Scroll mode is shown.
const shortsLayer = document.getElementById("shorts-layer")!;
let shortsPlayer: ShortsPlayer | null = null;
const shorts = () => (shortsPlayer ??= new ShortsPlayer(shortsLayer, () => soundOn));

function soundButton(): HTMLButtonElement {
  const b = el("button", "sound-btn");
  const paint = () => {
    b.textContent = soundOn ? "🔊" : "🔇";
    b.setAttribute("aria-label", soundOn ? "Mute" : "Turn sound on");
  };
  paint();
  b.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem("sound", soundOn ? "on" : "off");
    shorts().applySound();
    paint();
    document.querySelectorAll(".sound-btn").forEach((x) => { x.textContent = b.textContent; });
  };
  return b;
}

function iframe(id: string, autoplay: boolean): HTMLIFrameElement {
  const f = el("iframe");
  f.src = embedUrl(id, { autoplay, loop: autoplay });
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  f.allowFullscreen = true;
  f.title = "YouTube video";
  return f;
}

function thumbs(item: FeedItem): HTMLElement {
  const box = el("div", "thumbs");
  const make = (vote: "up" | "down", icon: string, label: string) => {
    const b = el("button", "thumb-btn", icon);
    b.dataset.vote = vote; // lets the CSS colour 👍 green and 👎 red when pressed
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", String(state.votes[item.id]?.vote === vote));
    b.onclick = (e) => {
      e.stopPropagation(); // don't open the player in Watch mode
      setState(votes.toggleVote(state, item, vote));
      scheduleSend();
      if (state.votes[item.id]?.vote === "down") render(); // 👎 hides it
      // Match by data-vote, not position: in Scroll mode the sound button shares this column.
      else box.querySelectorAll<HTMLElement>(".thumb-btn").forEach((x) => x.setAttribute("aria-pressed", String(state.votes[item.id]?.vote === x.dataset.vote)));
    };
    return b;
  };
  box.append(make("up", "👍", "More like this"), make("down", "👎", "Not for me"));
  return box;
}

function meta(item: FeedItem, withThumbs = true): HTMLElement {
  const m = el("div", "meta");
  m.append(
    el("span", "topic", item.verdict.topic),
    el("h2", "title", item.title),
    el("p", "channel", item.channelTitle),
    el("p", "reason", item.verdict.reason),
  );
  if (withThumbs) m.append(thumbs(item));
  return m;
}

function topicChips(items: FeedItem[]): HTMLElement {
  const bar = el("div", "chips");
  for (const t of [null, ...topicsIn(items)]) {
    const b = el("button", t === topic ? "chip on" : "chip", t ? topicLabel(t) : "All");
    b.onclick = () => { topic = t; render(); };
    bar.append(b);
  }
  return bar;
}

function empty(): HTMLElement {
  const e = el("div", "empty");
  e.append(
    el("p", undefined, mode === "scroll" ? "No Shorts yet." : "No long-form videos yet."),
    el("p", "hint", "The nightly job fills this in. Try the other mode, or check back tomorrow."),
  );
  return e;
}

// ── Scroll mode: one Short per screen, swipe up for the next. Only the visible one has a player.
function renderScroll(items: FeedItem[]) {
  const list = el("div", "scroll");
  const player = shorts();
  let watchTimer = 0;
  // Whichever slide is mostly on screen is "current": load it into the shared player.
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      const id = (target as HTMLElement).dataset.id!;
      player.show(id);
      clearTimeout(watchTimer);
      watchTimer = window.setTimeout(() => setState(votes.markWatched(state, id)), 3000);
    }
  }, { threshold: 0.6 });

  for (const item of items) {
    const slide = el("section", "slide");
    slide.dataset.id = item.id;
    const poster = el("div", "frame poster");
    poster.style.backgroundImage = `url("${item.thumbnail}")`;
    const side = thumbs(item);
    side.prepend(soundButton());
    slide.append(poster, meta(item, false), side);
    // Tap anywhere on the video (not on a button) to pause/play.
    slide.onclick = (e) => { if (!(e.target as HTMLElement).closest("button")) player.toggle(); };
    list.append(slide);
    observer.observe(slide);
  }
  // While swiping, show each slide's thumbnail over the (fixed) player so the motion looks right.
  let settle = 0;
  list.addEventListener("scroll", () => {
    list.classList.add("moving");
    clearTimeout(settle);
    settle = window.setTimeout(() => list.classList.remove("moving"), 120);
  }, { passive: true });
  app.append(list);
}

function renderWatch(items: FeedItem[]) {
  const grid = el("div", "grid");
  for (const item of items) {
    const card = el("div", "card");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    const thumb = el("div", "thumb");
    const img = el("img");
    img.src = item.thumbnail;
    img.alt = "";
    img.loading = "lazy";
    thumb.append(img, el("span", "dur", formatDuration(item.durationSeconds)));
    card.append(thumb, meta(item));
    card.onclick = () => { openPlayer(item.id); setState(votes.markWatched(state, item.id)); };
    card.onkeydown = (e) => { if (e.key === "Enter" && e.target === card) card.click(); };
    if (state.watched[item.id]) card.classList.add("watched");
    grid.append(card);
  }
  app.append(grid);
}

function openPlayer(id: string) {
  player.querySelector(".player-frame")!.replaceChildren(iframe(id, true));
  player.showModal();
}
player.querySelector(".close")!.addEventListener("click", () => player.close());
player.addEventListener("close", () => player.querySelector(".player-frame")!.replaceChildren());
player.addEventListener("click", (e) => { if (e.target === player) player.close(); });

function render() {
  document.body.dataset.mode = mode;
  modeButtons.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
  const all = itemsFor(mode, feed);
  if (topic && !all.some((i) => i.verdict.topic === topic)) topic = null;
  const items = votes.visible(itemsFor(mode, feed, topic), state);
  app.replaceChildren();
  if (all.length) app.append(topicChips(all));
  const scrolling = mode === "scroll" && items.length > 0;
  if (!scrolling) shortsPlayer?.stop();
  shortsLayer.hidden = !scrolling;
  if (!items.length) app.append(empty());
  else if (mode === "scroll") renderScroll(items);
  else renderWatch(items);
}

modeButtons.forEach((b) => {
  b.onclick = () => {
    mode = b.dataset.mode as Mode;
    localStorage.setItem("mode", mode);
    render();
  };
});

let pendingFeed: FeedItem[] | null = null;
const updateButton = document.getElementById("update") as HTMLButtonElement;

/** Fetch the feed. If it differs from what's shown, keep it in pendingFeed and return true. */
async function checkFeed(): Promise<boolean> {
  try {
    const res = await fetch("./feed.json", { cache: "no-cache" });
    if (!res.ok) return false;
    const next: FeedItem[] = await res.json();
    if (JSON.stringify(next.map((i) => i.id)) === JSON.stringify(feed.map((i) => i.id))) return false;
    pendingFeed = next;
    return true;
  } catch {
    return false; // offline: keep what we have
  }
}

function applyFeed() {
  if (!pendingFeed) return;
  feed = pendingFeed;
  pendingFeed = null;
  render();
}

updateSync();
checkFeed().then(() => (pendingFeed ? applyFeed() : render())); // render even if empty/offline
// Home-screen web apps have no reload button: check for a new version (and fresh videos) whenever the
// app is reopened. Brief trips away (e.g. mid-video) only show an "update" pill, so nothing jumps.
startUpdateChecks({
  checkFeed,
  applyFeed,
  offer: (apply) => {
    updateButton.hidden = !apply;
    updateButton.onclick = apply;
  },
});
