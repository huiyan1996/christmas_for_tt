/**
 * Performance / quality setting shared by the whole app.
 *
 *   qualitySetting: 'auto' | 'high' | 'low'   (user choice, persisted)
 *   isLowSpec:      effective low-spec flag    (what the scene / camera / CSS use)
 *
 * 'auto' starts in low-spec when the hardware looks weak (software WebGL renderer,
 * ≤2 CPU cores, ≤2 GB RAM, Data Saver) and also drops to low-spec at runtime when
 * the 3D scene keeps rendering below 30 fps. It never auto-upgrades (no flapping).
 */
import { ref, computed, watchEffect } from 'vue';

const SETTING_KEY = 'wishtree.quality';
const AUTO_LOW_KEY = 'wishtree.autoLow';
const MODES = ['auto', 'high', 'low'];

function detectWeakHardware() {
  try {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory; // Chromium only
    if (cores <= 2 || (mem && mem <= 2) || navigator.connection?.saveData) return true;

    // software rasterisers = no real GPU
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(renderer);
  } catch {
    return false;
  }
}

const saved = localStorage.getItem(SETTING_KEY);
export const qualitySetting = ref(MODES.includes(saved) ? saved : 'auto');
const autoLow = ref(localStorage.getItem(AUTO_LOW_KEY) === '1' || detectWeakHardware());

export const isLowSpec = computed(
  () => qualitySetting.value === 'low' || (qualitySetting.value === 'auto' && autoLow.value)
);

watchEffect(() => {
  localStorage.setItem(SETTING_KEY, qualitySetting.value);
  document.documentElement.classList.toggle('low-spec', isLowSpec.value);
});

/** Cycle auto → high → low → auto. Choosing auto again re-evaluates the hardware. */
export function cycleQuality() {
  const next = MODES[(MODES.indexOf(qualitySetting.value) + 1) % MODES.length];
  if (next === 'auto') {
    localStorage.removeItem(AUTO_LOW_KEY);
    autoLow.value = detectWeakHardware();
    resetFpsMonitor();
  }
  qualitySetting.value = next;
}

/* ---------------------------------------------------------------- fps monitor */
let reports = 0;
let slowStreak = 0;
export function resetFpsMonitor() {
  reports = 0;
  slowStreak = 0;
}

/**
 * Feed once-per-second fps samples from the scene.
 * @returns {boolean} true when this sample made 'auto' switch to low-spec
 */
export function reportFps(fps) {
  if (qualitySetting.value !== 'auto' || autoLow.value) return false;
  reports++;
  if (reports <= 3) return false; // warm-up: shader compile, data loading
  slowStreak = fps < 30 ? slowStreak + 1 : 0;
  if (slowStreak >= 4) {
    autoLow.value = true;
    localStorage.setItem(AUTO_LOW_KEY, '1');
    return true;
  }
  return false;
}
