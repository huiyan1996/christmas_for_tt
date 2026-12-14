/**
 * Background music: a shuffled playlist of public-domain Christmas recordings
 * (U.S. Air Force bands, see public/audio/CREDITS.md).
 *
 *  - ON by default, but browsers only allow sound after a user gesture, so playback starts on
 *    the visitor's first click / tap / key press anywhere. The on/off choice is remembered.
 *  - Gentle fade in / out, a short fade between tracks, pauses while the tab is hidden.
 *  - Only the current track is downloaded (preload="none" until it plays).
 */
import { ref, computed } from 'vue';

export const TRACKS = [
  { src: '/audio/silent-night.mp3', title: 'Silent Night', performer: 'USAF Band of the Rockies' },
  { src: '/audio/bleak-midwinter.mp3', title: 'In the Bleak Midwinter', performer: 'USAF Band of the Rockies · Stellar Brass' },
  { src: '/audio/first-noel.mp3', title: 'The First Noel', performer: 'USAF Band of Mid-America · Starlifter' },
  { src: '/audio/christmas-prelude.mp3', title: 'Christmas Prelude', performer: 'USAF Band of Mid-America' },
  { src: '/audio/le-divin-enfant.mp3', title: 'Il est né, le divin Enfant', performer: 'USAF Band of the Rockies · Galaxy Brass' },
  { src: '/audio/merry-bells-of-speyer.mp3', title: 'The Merry Bells of Speyer', performer: 'USAF Band of the Rockies · Stellar Brass' },
];

const PREF_KEY = 'wishtree.music';
const VOLUME = 0.45;
const FADE_IN_MS = 1800;
const FADE_OUT_MS = 900;
const TRACK_TAIL_S = 2.2; // start fading this long before a track ends

export const musicOn = ref(localStorage.getItem(PREF_KEY) !== 'off');
export const playing = ref(false);
const trackIndex = ref(0);
export const currentTrack = computed(() => TRACKS[order[trackIndex.value]]);

// a fresh random order each visit (Fisher–Yates), then the playlist loops in that order
const order = TRACKS.map((_, i) => i);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}

let audio = null;
let fadeRaf = 0;
let fading = false;

function el() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'none';
  audio.volume = 0;
  audio.addEventListener('ended', () => next());
  audio.addEventListener('timeupdate', () => {
    if (!fading && audio.duration && audio.duration - audio.currentTime < TRACK_TAIL_S) next();
  });
  audio.addEventListener('error', () => setTimeout(() => next(), 500)); // skip a broken file
  audio.addEventListener('pause', () => (playing.value = false));
  audio.addEventListener('playing', () => (playing.value = true));
  return audio;
}

function fadeTo(target, ms) {
  cancelAnimationFrame(fadeRaf);
  const a = el();
  const from = a.volume;
  const start = performance.now();
  fading = true;
  return new Promise((resolve) => {
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      a.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) fadeRaf = requestAnimationFrame(step);
      else { fading = false; resolve(); }
    };
    fadeRaf = requestAnimationFrame(step);
  });
}

function load(i) {
  trackIndex.value = (i + TRACKS.length) % TRACKS.length;
  const a = el();
  a.src = currentTrack.value.src;
  a.preload = 'auto';
}

async function start() {
  const a = el();
  if (!a.src) load(trackIndex.value);
  try {
    await a.play();
  } catch {
    return false; // still blocked (no user gesture yet) — the first-gesture listener retries
  }
  fadeTo(VOLUME, FADE_IN_MS);
  return true;
}

async function stop() {
  if (!audio || audio.paused) return;
  await fadeTo(0, FADE_OUT_MS);
  audio.pause();
}

/** Skip to the next track (fades out the current one). */
export async function next() {
  const wasPlaying = audio && !audio.paused;
  if (wasPlaying) await fadeTo(0, FADE_OUT_MS);
  load(trackIndex.value + 1);
  if (wasPlaying || musicOn.value) await start();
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
  if (document.hidden && audio && !audio.paused) {
    pausedByVisibility = true;
    audio.pause();
  } else if (!document.hidden && pausedByVisibility) {
    pausedByVisibility = false;
    if (musicOn.value) { audio.volume = 0; start(); }
  }
});
