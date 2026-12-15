/**
 * Background music: one song on a loop, in two qualities.
 *
 *  - bgm-lite.mp3 (96 kbps, ~4 MB) plays first so music starts quickly.
 *  - While it plays, the original bgm.mp3 (320 kbps, ~13 MB) downloads in the background. When
 *    the lite version reaches its end, the loop continues with the original from then on
 *    (if it isn't ready yet, the lite version just loops again and we check next time).
 *  - ON by default, but browsers only allow sound after a user gesture, so playback starts on
 *    the visitor's first click / tap / key press anywhere. The on/off choice is remembered.
 *  - Gentle fade in / out, pauses while the tab is hidden.
 */
import { ref } from 'vue';

const LITE_SRC = '/audio/bgm-lite.mp3';
const HQ_SRC = '/audio/bgm.mp3';
const HQ_DELAY_MS = 4000; // let the lite version get going before the big download starts
const PREF_KEY = 'wishtree.music';
const VOLUME = 0.45;
const FADE_IN_MS = 1800;
const FADE_OUT_MS = 900;

export const musicOn = ref(localStorage.getItem(PREF_KEY) !== 'off');
export const playing = ref(false);

let lite = null;    // the quick-start element
let hq = null;      // the original, created once lite is playing
let hqReady = false;
let cur = null;     // whichever element is the one we control now
let fadeRaf = 0;

function makeAudio(src, loop) {
  const a = new Audio();
  a.preload = 'none';
  a.loop = loop;
  a.volume = 0;
  a.src = src;
  a.addEventListener('pause', () => { if (a === cur) playing.value = false; });
  a.addEventListener('playing', () => { if (a === cur) playing.value = true; });
  return a;
}

function el() {
  if (cur) return cur;
  lite = makeAudio(LITE_SRC, false); // not looped: at its end we decide lite-again vs original
  lite.addEventListener('playing', prefetchHq, { once: true });
  lite.addEventListener('ended', onLiteEnded);
  cur = lite;
  return cur;
}

function prefetchHq() {
  setTimeout(() => {
    if (hq) return;
    hq = makeAudio(HQ_SRC, true);
    hq.addEventListener('canplaythrough', () => (hqReady = true), { once: true });
    hq.addEventListener('error', () => { hq = null; hqReady = false; }); // keep looping the lite one
    hq.preload = 'auto';
    hq.load();
  }, HQ_DELAY_MS);
}

async function onLiteEnded() {
  if (!musicOn.value) return;
  if (hqReady && hq) {
    hq.currentTime = 0;
    hq.volume = lite.volume;
    cur = hq;
    lite.removeAttribute('src'); // free the lite buffer; the original loops from here on
    lite.load();
    lite = null;
    try { await hq.play(); } catch { /* resumes on the next toggle / gesture */ }
  } else {
    lite.currentTime = 0;
    try { await lite.play(); } catch { /* ditto */ }
  }
}

function fadeTo(target, ms) {
  cancelAnimationFrame(fadeRaf);
  const a = el();
  const from = a.volume;
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      a.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) fadeRaf = requestAnimationFrame(step);
      else resolve();
    };
    fadeRaf = requestAnimationFrame(step);
  });
}

async function start() {
  const a = el();
  if (a.preload === 'none') a.preload = 'auto';
  try {
    await a.play();
  } catch {
    return false; // still blocked (no user gesture yet) — the first-gesture listener retries
  }
  fadeTo(VOLUME, FADE_IN_MS);
  return true;
}

async function stop() {
  if (!cur || cur.paused) return;
  await fadeTo(0, FADE_OUT_MS);
  cur.pause();
}

export function toggleMusic() {
  musicOn.value = !musicOn.value;
  localStorage.setItem(PREF_KEY, musicOn.value ? 'on' : 'off');
  if (musicOn.value) start();
  else stop();
}

/* ---- start on the first user gesture (autoplay policy) */
function onFirstGesture(e) {
  if (e.target?.closest?.('[data-music-toggle]')) return; // that click is handled by toggleMusic
  removeGestureListeners();
  if (musicOn.value) start();
}
const GESTURES = ['pointerdown', 'keydown', 'touchstart'];
function removeGestureListeners() {
  GESTURES.forEach((g) => window.removeEventListener(g, onFirstGesture, true));
}
GESTURES.forEach((g) => window.addEventListener(g, onFirstGesture, { capture: true, passive: true }));

/* ---- be polite: pause while the tab is hidden, resume when it comes back */
let pausedByVisibility = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && cur && !cur.paused) {
    pausedByVisibility = true;
    cur.pause();
  } else if (!document.hidden && pausedByVisibility) {
    pausedByVisibility = false;
    if (musicOn.value) { cur.volume = 0; start(); }
  }
});
