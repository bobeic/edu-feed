import "./style.css";
import { defaultMode, embedUrl, formatDuration, itemsFor, topicLabel, topicsIn, type FeedItem, type Mode } from "./feed.js";
import * as votes from "./votes.js";
import { ShortPlayer } from "./shorts-player.js";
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

function updateSync() {
  const n = votes.unsynced(state).length;
  syncButton.hidden = n === 0;
  syncButton.textContent = `Send ${n} vote${n === 1 ? "" : "s"}`;
}

syncButton.onclick = () => {
  const pending = votes.unsynced(state);
  window.open(votes.issueUrl(pending), "_blank", "noopener");
  setState(votes.markSynced(state, pending.map((v) => v.id)));
};

/** Tiny element helper. Text always goes through textContent, so titles can't inject HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Shorts start muted (the only way phones allow autoplay); the remembered 🔊 button unmutes them.
let soundOn = localStorage.getItem("sound") === "on";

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
    ShortPlayer.setSoundAll(soundOn);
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
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", String(state.votes[item.id]?.vote === vote));
    b.onclick = (e) => {
      e.stopPropagation(); // don't open the player in Watch mode
      setState(votes.toggleVote(state, item, vote));
      if (state.votes[item.id]?.vote === "down") render(); // 👎 hides it
      else box.querySelectorAll("button").forEach((x, i) => x.setAttribute("aria-pressed", String(state.votes[item.id]?.vote === (i ? "down" : "up"))));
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
  const timers = new Map<string, number>();
  const live = new Map<string, ShortPlayer>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const slide = target as HTMLElement;
      const frame = slide.querySelector(".frame")!;
      const id = slide.dataset.id!;
      if (isIntersecting && !live.has(id)) {
        live.set(id, new ShortPlayer(frame as HTMLElement, id, () => soundOn));
        timers.set(id, window.setTimeout(() => setState(votes.markWatched(state, id)), 3000));
      }
      if (!isIntersecting) {
        live.get(id)?.destroy(); // stop playback + free memory
        live.delete(id);
        clearTimeout(timers.get(id));
      }
    }
  }, { threshold: 0.6 });

  for (const item of items) {
    const slide = el("section", "slide");
    slide.dataset.id = item.id;
    const side = thumbs(item);
    side.prepend(soundButton());
    slide.append(el("div", "frame"), meta(item, false), side);
    list.append(slide);
    observer.observe(slide);
  }
  app.append(list);
}

// ── Watch mode: grid of thumbnails, click to open a player.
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

async function load() {
  try {
    const res = await fetch("./feed.json", { cache: "no-cache" });
    feed = res.ok ? await res.json() : [];
  } catch {
    feed = [];
  }
  render();
}
updateSync();
load();
// Home-screen web apps have no reload button: check for a new version (and fresh videos) whenever the app is reopened.
startUpdateChecks(load);
