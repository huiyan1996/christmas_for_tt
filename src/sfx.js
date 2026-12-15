/**
 * Small synthesized sound effects (WebAudio oscillators, no files):
 * lock-on chime, wand sparkle, open whoosh, close, scatter / gather sweep.
 *
 * Browsers only allow audio after a user gesture: unlock() is called on the first pointer / key
 * press. The on/off choice is remembered in localStorage.
 */
import { ref, watch } from 'vue';

const KEY = 'wishtree.sfx';
const SPARKLE_NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];

function stored() {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Reactive on/off switch for the UI. */
export const sfxOn = ref(stored());
watch(sfxOn, (on) => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch { /* private mode */ }
});

let ctx = null;
let out = null;
let lastSparkle = 0;
let lastLock = 0;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(ctx.destination);
    // soft echo
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.36;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.38;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1450;
    delay.connect(lp);
    lp.connect(feedback);
    feedback.connect(delay);
    lp.connect(master);
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(master);
    out.connect(delay);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return true;
}

const ready = () => sfxOn.value && ensure() && ctx.state !== 'closed';

function chime(freq, at, dur, gain) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, at);
  const g = ctx.createGain();
  g.gain.setValueAtTime(1e-4, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.018);
  g.gain.exponentialRampToValueAtTime(1e-4, at + dur);
  o.connect(g);
  g.connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function piano(freq, at, dur, gain) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(1e-4, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.042);
  g.gain.exponentialRampToValueAtTime(gain * 0.45, at + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(1e-4, at + dur + 0.9);
  const h = ctx.createGain();
  h.gain.setValueAtTime(1e-4, at);
  h.gain.linearRampToValueAtTime(gain * 0.14, at + 0.03);
  h.gain.exponentialRampToValueAtTime(1e-4, at + dur * 0.4);
  const end = at + dur + 1;
  for (const [f, dest] of [[freq, g], [freq * 1.0018, g], [freq * 2, h]]) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, at);
    o.connect(dest);
    o.start(at);
    o.stop(end);
  }
  g.connect(out);
  h.connect(out);
}

export const sfx = {
  /** Call from a user gesture (first click / key) so later sounds may play. */
  unlock() {
    if (sfxOn.value) ensure();
  },
  /** Soft two-note chime when the wand locks onto a polaroid. */
  lockOn() {
    if (!ready()) return;
    const now = performance.now();
    if (now - lastLock < 200) return;
    lastLock = now;
    const t = ctx.currentTime;
    chime(659.25, t, 0.32, 0.1);
    chime(987.77, t + 0.06, 0.48, 0.11);
  },
  /** Random high note while the wand moves fast (rate-limited). */
  sparkle(speed = 1) {
    if (!sfxOn.value || !ctx || ctx.state !== 'running') return;
    const now = performance.now();
    if (now - lastSparkle < Math.max(130, 260 - speed * 22)) return;
    lastSparkle = now;
    chime(SPARKLE_NOTES[Math.floor(Math.random() * SPARKLE_NOTES.length)], ctx.currentTime, 0.45, Math.min(0.075, 0.03 + speed * 0.009));
  },
  /** A polaroid flies out to be read. */
  open() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [493.88, 587.33, 783.99].forEach((f, i) => piano(f, t + i * 0.07, 0.55, 0.1));
    [987.77, 1174.66].forEach((f, i) => piano(f, t + 0.32 + i * 0.065, 0.9, 0.07));
  },
  /** The letter closes and the polaroid goes back. */
  close() {
    if (!ready()) return;
    const t = ctx.currentTime;
    chime(659.25, t, 0.35, 0.08);
    chime(493.88, t + 0.08, 0.45, 0.09);
  },
  /** Sweep up (scatter into space) or down (gather back into the tree). */
  scatter(on = true) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(on ? 140 : 380, t);
    o.frequency.exponentialRampToValueAtTime(on ? 392 : 130, t + 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(1e-3, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.16);
    g.gain.exponentialRampToValueAtTime(1e-3, t + 0.92);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.96);
    (on ? [392, 493.88, 587.33, 739.99, 987.77] : [987.77, 739.99, 587.33, 493.88, 392]).forEach((f, i) => piano(f, t + 0.05 + i * 0.08, 1.4, 0.1));
  },
};
