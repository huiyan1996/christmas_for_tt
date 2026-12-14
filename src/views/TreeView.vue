<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, shallowRef, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from '../i18n/index.js';
import { fetchWishes } from '../api/wishes.js';
import { isLowSpec, reportFps, resetFpsMonitor } from '../perf.js';
import { POLAROID } from '../constants.js';
import GesturePanel from '../components/GesturePanel.vue';
import WishModal from '../components/WishModal.vue';
import { focusLayout } from '../three/focusLayout.js';
import OrnamentIcon from '../components/OrnamentIcon.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const sceneEl = ref(null);
const scene = shallowRef(null);
const sceneError = ref(false);
const wishes = ref([]);
const loading = ref(true);
const introOpen = ref(true);
const demo = ref(false);
const currentIndex = ref(-1);
const scattered = ref(false);
const hover = ref(null);
const cameraOn = ref(false);
const toast = ref(null);
const hintDim = ref(false);

const focused = computed(() => currentIndex.value >= 0);
const currentWish = computed(() => wishes.value[currentIndex.value] || null);
const gestureMode = computed(() => (focused.value ? 'modal' : 'browse'));
const hoverWish = computed(() => (hover.value ? wishes.value[hover.value.index] : null));
const photoCount = computed(() => wishes.value.filter((w) => w.ornamentType === POLAROID && w.photo?.src).length);
const hintKey = computed(() => (focused.value ? 'focus' : scattered.value ? 'orbit' : 'tree'));
const statusText = computed(() => {
  const n = String(wishes.value.length).padStart(2, '0');
  if (focused.value) return `WISH ${String(currentIndex.value + 1).padStart(2, '0')} / ${n}`;
  return `${scattered.value ? 'ORBIT' : 'TREE'} / ${n} WISHES`;
});

/* -------------------------------------------------- focus / scatter */
function openWish(i) {
  if (i < 0 || i >= wishes.value.length) return;
  currentIndex.value = i;
  hover.value = null;
  scene.value?.focus(i);
}
function closeWish() {
  if (!focused.value) return;
  currentIndex.value = -1;
  scene.value?.clearFocus();
  if (route.query.wish) router.replace({ query: {} });
}
const modalRef = ref(null);
const viewport = ref({ w: window.innerWidth, h: window.innerHeight });
const onResize = () => (viewport.value = { w: window.innerWidth, h: window.innerHeight });
const letterAnchor = computed(() => focusLayout(viewport.value.w, viewport.value.h));

// soft out-of-focus lights behind a focused wish (fixed pattern, so it never jumps)
const BOKEH_COLORS = ['234,201,130', '255,214,150', '196,72,60', '120,190,140', '255,236,200'];
const bokeh = Array.from({ length: 22 }, (_, i) => {
  const r = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  const side = i % 2 ? 1 : -1;
  const x = 50 + side * (14 + r(1) * 36);   // mostly towards the sides
  return {
    left: x + '%', top: 6 + r(2) * 88 + '%',
    size: Math.round(24 + r(3) ** 2 * 150) + 'px',
    color: BOKEH_COLORS[i % BOKEH_COLORS.length],
    alpha: (0.16 + r(4) * 0.3).toFixed(2),
    delay: -(r(5) * 14).toFixed(1) + 's',
    dur: (10 + r(6) * 10).toFixed(1) + 's',
  };
});
const slideDir = ref('next');
function step(delta) {
  const n = wishes.value.length;
  if (!focused.value || n < 2) return;
  slideDir.value = delta > 0 ? 'next' : 'prev';
  openWish((currentIndex.value + delta + n) % n);
}
function setScattered(on) {
  scattered.value = on;
  scene.value?.setScattered(on);
  if (on) closeWish();
}
const toggleScatter = () => setScattered(!scattered.value);

/* -------------------------------------------------- toasts, hints */
let toastTimer = 0;
function showToast(text, kind = 'info') {
  toast.value = { text, kind, id: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), kind === 'warn' ? 2600 : 1400);
}
let hintTimer = 0;
function wakeHint() {
  hintDim.value = false;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => (hintDim.value = true), 9000);
}
watch(hintKey, wakeHint);

/* -------------------------------------------------- gestures */
function onGestureRotate(v) {
  if (!focused.value) scene.value?.setGestureVelocity(v);
}
function onGesturePinch() {
  if (focused.value) return;
  const idx = scene.value?.pickNearestToCenter() ?? -1;
  if (idx >= 0) {
    showToast(t('gesture.fired.pinch'));
    openWish(idx);
  } else showToast(t('tree.noTarget'), 'warn');
}
function onGestureFist() {
  showToast(t('gesture.fired.fist'));
  if (focused.value) closeWish();
  else toggleScatter();
}
function onCameraChange(on) {
  cameraOn.value = on;
  if (!on) scene.value?.setGestureVelocity(0);
}

/* -------------------------------------------------- keyboard */
function onKey(e) {
  if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  if (introOpen.value && !loading.value && (e.key === 'Enter' || e.key === ' ')) return dismissIntro();
  if (e.key === 'Escape') closeWish();
  else if (e.key === 'ArrowRight') { if (!modalRef.value?.turn(1)) step(1); }
  else if (e.key === 'ArrowLeft') { if (!modalRef.value?.turn(-1)) step(-1); }
  else if (e.key === ' ' && (e.target === document.body || e.target === sceneEl.value)) {
    e.preventDefault();
    if (focused.value) closeWish();
    else toggleScatter();
  }
}

/* -------------------------------------------------- data + opening */
let introTimer = 0;
async function load() {
  loading.value = true;
  const res = await fetchWishes();
  wishes.value = res.wishes;
  demo.value = res.demo;
  loading.value = false;
  scene.value?.setWishes(wishes.value);
  await nextTick();
  introTimer = setTimeout(dismissIntro, route.query.wish ? 300 : 2600);
}

function dismissIntro() {
  if (!introOpen.value || loading.value) return;
  clearTimeout(introTimer);
  introOpen.value = false;
  scene.value?.playOpening();
  wakeHint();
  focusFromQuery(2600);
}

function focusFromQuery(delay = 0) {
  const id = route.query.wish;
  if (!id) return;
  const idx = wishes.value.findIndex((w) => w._id === id);
  if (idx >= 0) setTimeout(() => openWish(idx), delay); // let the opening swirl settle first
  else showToast(t('tree.notFound'), 'warn');
}

watch(() => route.query.wish, (id) => id && !introOpen.value && focusFromQuery());
watch(isLowSpec, (low) => scene.value?.setLowSpec(low));
watch(focused, (f) => document.body.classList.toggle('tree-focus', f));

onMounted(async () => {
  try {
    const { KeepsakeTree } = await import('../three/KeepsakeTree.js');
    scene.value = new KeepsakeTree(sceneEl.value, {
      onItemClick: (i) => (currentIndex.value === i ? closeWish() : openWish(i)),
      onBackgroundClick: () => (focused.value ? closeWish() : toggleScatter()),
      onHover: (info) => (hover.value = focused.value ? null : info),
      onFps: (fps) => {
        if (reportFps(fps)) showToast(t('perf.switched'), 'warn');
      },
    }, { lowSpec: isLowSpec.value });
    if (import.meta.env.DEV) window.__tree = { scene: scene.value, openWish, setScattered };
  } catch (e) {
    console.error('[tree] WebGL unavailable', e);
    sceneError.value = true;
  }
  resetFpsMonitor();
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  load();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  clearTimeout(toastTimer);
  clearTimeout(hintTimer);
  clearTimeout(introTimer);
  document.body.classList.remove('tree-focus');
  scene.value?.dispose();
  scene.value = null;
});
</script>

<template>
  <main class="tree-view" :class="{ focused, ready: !introOpen }">
    <div ref="sceneEl" class="scene" tabindex="-1" :aria-label="t('brand')" />
    <p v-if="sceneError" class="scene-note">WebGL is not available on this device.</p>
    <div class="scrim" aria-hidden="true" />
    <div class="bokeh" aria-hidden="true">
      <span class="halo" />
      <i
        v-for="(b, i) in bokeh"
        :key="i"
        :style="{ left: b.left, top: b.top, width: b.size, height: b.size, '--c': b.color, '--a': b.alpha, animationDelay: b.delay, animationDuration: b.dur }"
      />
    </div>

    <!-- intro veil: shown while loading, fades into the opening swirl -->
    <Transition name="intro">
      <div v-if="introOpen" class="intro" @click="dismissIntro">
        <div class="intro-inner">
          <div class="kicker">{{ t('tree.kicker') }}</div>
          <h1><span>{{ t('tree.introA') }}</span><em>{{ t('tree.introB') }}</em></h1>
          <div class="orn" />
          <p class="intro-text">{{ loading ? t('tree.loading') : t('tree.introText') }}</p>
        </div>
      </div>
    </Transition>

    <div class="ui">
      <!-- bottom-left: count, state toggle, call to action -->
      <section class="dock">
        <p class="count">
          <template v-if="wishes.length">
            {{ t('tree.count', { n: wishes.length }) }}
            <small v-if="photoCount">· {{ t('tree.photoCount', { n: photoCount }) }}</small>
          </template>
          <template v-else-if="!loading">{{ t('tree.empty') }}</template>
        </p>
        <p v-if="demo" class="demo">⚠️ {{ t('tree.demo') }}</p>
        <div class="dock-actions">
          <button type="button" class="pill" :class="{ active: scattered }" :aria-pressed="scattered" @click.stop="toggleScatter">
            {{ scattered ? t('tree.gather') : t('tree.scatter') }}
          </button>
          <RouterLink to="/submit" class="pill primary">{{ t('tree.makeWish') }}</RouterLink>
        </div>
        <div class="status">{{ statusText }}</div>
      </section>

      <div class="hint" :class="{ dim: hintDim || focused }">
        <template v-for="(h, i) in t('tree.hint.' + hintKey)" :key="hintKey + i">
          <b v-if="i">·</b><span>{{ h }}</span>
        </template>
      </div>
    </div>

    <!-- gesture crosshair (centre of screen) -->
    <div v-if="cameraOn && !focused" class="crosshair" aria-hidden="true">
      <span class="ring" /><span class="dot" />
      <small>{{ t('gesture.crosshair') }}</small>
    </div>

    <!-- hover tooltip -->
    <div v-if="hoverWish && !focused" class="tooltip" :style="{ left: hover.x + 'px', top: hover.y + 'px' }">
      <OrnamentIcon :type="hoverWish.ornamentType" :size="20" />
      <span>{{ hoverWish.nickname }}</span>
    </div>

    <Transition name="toast">
      <div v-if="toast" :key="toast.id" class="toast" :class="toast.kind">{{ toast.text }}</div>
    </Transition>

    <WishModal
      ref="modalRef"
      :wish="currentWish"
      :direction="slideDir"
      :anchor="letterAnchor"
      :gesture-active="cameraOn"
      :index="currentIndex"
      :total="wishes.length"
      @close="closeWish"
      @next="step(1)"
      @prev="step(-1)"
    />

    <GesturePanel
      :mode="gestureMode"
      :auto-collapse="focused"
      @rotate="onGestureRotate"
      @pinch="onGesturePinch"
      @fist="onGestureFist"
      @active-change="onCameraChange"
    />
  </main>
</template>

<style scoped>
.tree-view { position: fixed; inset: 0; background: var(--bg); }
.scene { position: absolute; inset: 0; cursor: grab; outline: none; }
.scene:active { cursor: grabbing; }
.scene-note { position: fixed; bottom: 64px; left: 50%; transform: translateX(-50%); z-index: 6; color: var(--text-dim); font-size: 13px; }
.scrim {
  position: fixed; inset: 0; pointer-events: none; opacity: 0; transition: opacity .9s ease;
  background: radial-gradient(ellipse at 50% 46%, rgba(0, 23, 17, 0) 24%, rgba(0, 14, 10, .65));
}
.focused .scrim { opacity: 1; }

/* ---------- focus backdrop: drifting bokeh + a warm halo behind the photo and letter */
.bokeh { position: fixed; inset: 0; pointer-events: none; overflow: hidden; opacity: 0; transition: opacity 1.2s ease; }
.focused .bokeh { opacity: 1; }
.bokeh .halo {
  position: absolute; left: 50%; top: 52%; width: min(1100px, 90vw); height: 80vh; transform: translate(-50%, -50%);
  background: radial-gradient(ellipse at center, rgba(234, 201, 130, .13), rgba(234, 201, 130, .04) 45%, transparent 70%);
  animation: halo 7s ease-in-out infinite alternate;
}
.bokeh i {
  position: absolute; border-radius: 50%; transform: translate(-50%, -50%);
  background: radial-gradient(circle at 50% 50%, rgba(var(--c), var(--a)) 0%, rgba(var(--c), calc(var(--a) * .55)) 45%, rgba(var(--c), 0) 70%);
  box-shadow: inset 0 0 0 1px rgba(var(--c), calc(var(--a) * .35));
  animation: bokeh-drift ease-in-out infinite alternate;
}
@keyframes bokeh-drift {
  0% { transform: translate(-50%, -50%) scale(.9); opacity: .55; }
  50% { opacity: 1; }
  100% { transform: translate(calc(-50% + 18px), calc(-50% - 34px)) scale(1.08); opacity: .7; }
}
@keyframes halo { to { opacity: .7; transform: translate(-50%, -50%) scale(1.06); } }
@media (prefers-reduced-motion: reduce) { .bokeh i, .bokeh .halo { animation: none; } }

/* ---------- intro */
.intro {
  position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; cursor: pointer;
  background: radial-gradient(ellipse at 50% 46%, rgba(234, 201, 130, .08), transparent 40%), rgba(0, 23, 17, .82);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
}
.intro-inner { width: min(860px, 92vw); text-align: center; }
.intro-inner > * { opacity: 0; transform: translateY(12px); animation: rise 1.15s var(--ease) forwards; }
.kicker { font-size: 11px; letter-spacing: .24em; color: var(--gold); margin-bottom: 24px; animation-delay: .1s !important; }
h1 {
  margin: 0; font-family: var(--serif); font-weight: 400; display: flex; flex-direction: column; align-items: center;
  font-size: clamp(42px, 7.6vw, 92px); line-height: 1.1; letter-spacing: -.03em; color: #fff8e8; animation-delay: .25s !important;
}
h1 em { font-style: normal; color: var(--gold); }
.orn { width: 36px; height: 1px; background: rgba(234, 201, 130, .38); margin: 30px auto 0; animation-delay: .5s !important; }
.intro-text { max-width: 520px; margin: 24px auto 0; font-size: clamp(14px, 1.3vw, 17px); line-height: 1.9; color: rgba(243, 238, 225, .76); letter-spacing: .03em; animation-delay: .65s !important; }
@keyframes rise { to { opacity: 1; transform: none; } }
.intro-leave-active { transition: opacity .9s ease; }
.intro-leave-to { opacity: 0; }

/* ---------- overlay UI */
.ui { position: fixed; inset: 0; pointer-events: none; z-index: 20; opacity: 0; transition: opacity 1.4s ease .45s; }
.ready .ui { opacity: 1; }
.dock { position: absolute; left: 28px; bottom: 22px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; max-width: 380px; transition: opacity .6s ease; }
.focused .dock { opacity: 0; pointer-events: none; }
.count { margin: 0; font-family: var(--serif); font-size: 17px; color: #f1e4c6; letter-spacing: .04em; }
.count small { font-family: var(--font); font-size: 12px; color: var(--text-dim); letter-spacing: .02em; }
.demo { margin: 0; font-size: 12px; color: #f5c798; }
.count, .demo { text-shadow: 0 1px 10px rgba(0, 17, 11, .95), 0 0 2px rgba(0, 17, 11, .9); }
.dock-actions { display: flex; gap: 2px; padding: 4px; border-radius: 999px; background: var(--glass); border: 1px solid var(--line); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 12px 32px rgba(0, 0, 0, .32); pointer-events: auto; }
.pill {
  border: 1px solid transparent; background: transparent; color: rgba(243, 238, 225, .82); border-radius: 999px;
  padding: 9px 16px; font-size: 12.5px; letter-spacing: .05em; transition: all .28s var(--ease); white-space: nowrap; text-decoration: none;
}
.pill:hover { color: #fff8e8; background: rgba(234, 201, 130, .12); }
.pill.active { color: #fae6b7; background: rgba(234, 201, 130, .18); border-color: rgba(234, 201, 130, .46); }
.pill.primary { color: #1a2115; font-weight: 650; background: linear-gradient(115deg, #f1d79b, #d7a85d); border-color: #efd799; box-shadow: inset 0 1px rgba(255, 243, 205, .4); }
.pill.primary:hover { background: #f3d89c; }
.status { display: flex; align-items: center; gap: 10px; font-size: 10px; letter-spacing: .16em; color: rgba(234, 201, 130, .55); font-variant-numeric: tabular-nums; }
.status::before { content: ''; width: 18px; height: 1px; background: var(--gold); opacity: .7; }
.hint {
  position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; gap: 12px; align-items: center;
  font-size: 11px; letter-spacing: .06em; color: rgba(243, 238, 225, .52); white-space: nowrap; transition: opacity 1.5s ease;
}
.hint b { font-weight: 400; color: rgba(234, 201, 130, .72); }
.hint.dim { opacity: 0; }

.crosshair { position: fixed; left: 50%; top: 50%; z-index: 20; transform: translate(-50%, -50%); pointer-events: none; display: grid; place-items: center; }
.crosshair .ring { width: 64px; height: 64px; border-radius: 50%; border: 1.5px dashed rgba(234, 201, 130, .85); animation: spin 6s linear infinite; box-shadow: 0 0 24px rgba(234, 201, 130, .3); }
.crosshair .dot { position: absolute; width: 7px; height: 7px; border-radius: 50%; background: var(--gold); top: 28px; }
.crosshair small { margin-top: 8px; font-size: 12px; color: var(--gold); text-shadow: 0 1px 4px #000; white-space: nowrap; }

.tooltip {
  position: absolute; z-index: 25; transform: translate(14px, -120%); padding: 6px 12px; border-radius: 999px; display: flex; gap: 6px; align-items: center;
  font-size: 12.5px; pointer-events: none; color: #f1e4c6; background: rgba(14, 38, 28, .9); border: 1px solid rgba(164, 142, 93, .55);
}

.toast {
  position: fixed; z-index: 55; left: 50%; top: 82px; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px;
  border: 1px solid rgba(164, 142, 93, .65); background: rgba(14, 38, 28, .92); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  color: #f1e4c6; font-size: 13px; letter-spacing: .03em; box-shadow: 0 8px 30px rgba(0, 0, 0, .45);
}
.toast.warn { color: #f5c798; }
.toast-enter-active, .toast-leave-active { transition: all .35s var(--ease); }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, -8px); }

@keyframes spin { to { transform: rotate(360deg); } }

html.low-spec .dock-actions, html.low-spec .intro, html.low-spec .toast { backdrop-filter: none; -webkit-backdrop-filter: none; }

@media (max-width: 720px) {
  .dock { left: 12px; right: 12px; bottom: 66px; max-width: none; gap: 6px; }
  .count { font-size: 14px; }
  .demo { font-size: 11px; }
  .status, .hint { display: none; }
}
</style>
