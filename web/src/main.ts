import "./style.css";
import { defaultMode, embedUrl, formatDuration, itemsFor, topicLabel, topicsIn, type FeedItem, type Mode } from "./feed.js";

const app = document.getElementById("app")!;
const player = document.getElementById("player") as HTMLDialogElement;
const modeButtons = document.querySelectorAll<HTMLButtonElement>(".modes button");

let feed: FeedItem[] = [];
let mode: Mode = defaultMode(window.innerWidth, localStorage.getItem("mode"));
let topic: string | null = null;

/** Tiny element helper. Text always goes through textContent, so titles can't inject HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function iframe(id: string, autoplay: boolean): HTMLIFrameElement {
  const f = el("iframe");
  f.src = embedUrl(id, { autoplay, loop: autoplay });
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  f.allowFullscreen = true;
  f.title = "YouTube video";
  return f;
}

function meta(item: FeedItem): HTMLElement {
  const m = el("div", "meta");
  m.append(
    el("span", "topic", item.verdict.topic),
    el("h2", "title", item.title),
    el("p", "channel", item.channelTitle),
    el("p", "reason", item.verdict.reason),
  );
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
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const slide = target as HTMLElement;
      const frame = slide.querySelector(".frame")!;
      if (isIntersecting && !frame.firstChild) frame.append(iframe(slide.dataset.id!, true));
      if (!isIntersecting) frame.replaceChildren(); // stop playback + free memory
    }
  }, { threshold: 0.6 });

  for (const item of items) {
    const slide = el("section", "slide");
    slide.dataset.id = item.id;
    slide.append(el("div", "frame"), meta(item));
    list.append(slide);
    observer.observe(slide);
  }
  app.append(list);
}

// ── Watch mode: grid of thumbnails, click to open a player.
function renderWatch(items: FeedItem[]) {
  const grid = el("div", "grid");
  for (const item of items) {
    const card = el("button", "card");
    const thumb = el("div", "thumb");
    const img = el("img");
    img.src = item.thumbnail;
    img.alt = "";
    img.loading = "lazy";
    thumb.append(img, el("span", "dur", formatDuration(item.durationSeconds)));
    card.append(thumb, meta(item));
    card.onclick = () => openPlayer(item.id);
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
  const items = itemsFor(mode, feed, topic);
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
load();
