<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, shallowRef, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from '../i18n/index.js';
import { fetchWishes } from '../api/wishes.js';
import { isLowSpec, reportFps, resetFpsMonitor } from '../perf.js';
import { ChristmasScene } from '../three/ChristmasScene.js';
import GesturePanel from '../components/GesturePanel.vue';
import WishModal from '../components/WishModal.vue';
import OrnamentIcon from '../components/OrnamentIcon.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const sceneEl = ref(null);
const scene = shallowRef(null);
const wishes = ref([]);
const loading = ref(true);
const demo = ref(false);
const currentIndex = ref(-1);
const slideDir = ref('next');
const hover = ref(null);
const cameraOn = ref(false);
const toast = ref(null);
const isNarrow = ref(window.innerWidth <= 1100);

const modalOpen = computed(() => currentIndex.value >= 0);
const currentWish = computed(() => wishes.value[currentIndex.value] || null);
const gestureMode = computed(() => (modalOpen.value ? 'modal' : 'browse'));
const hoverWish = computed(() => (hover.value ? wishes.value[hover.value.index] : null));

/* -------------------------------------------------- modal state (mutually exclusive modes) */
function openWish(i) {
  if (i < 0 || i >= wishes.value.length) return;
  currentIndex.value = i;
  hover.value = null;
  scene.value?.focusOrnament(i);
}
function closeWish() {
  if (!modalOpen.value) return;
  currentIndex.value = -1;
  scene.value?.clearFocus();
  if (route.query.wish) router.replace({ query: {} });
}
function step(delta) {
  const n = wishes.value.length;
  if (!modalOpen.value || n < 2) return;
  slideDir.value = delta > 0 ? 'next' : 'prev';
  openWish((currentIndex.value + delta + n) % n);
}

/* -------------------------------------------------- gesture → actions */
let toastTimer = 0;
function showToast(text, kind = 'info') {
  toast.value = { text, kind, id: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), kind === 'warn' ? 2600 : 1300);
}

function onGestureRotate(v) {
  if (!modalOpen.value) scene.value?.setGestureVelocity(v);
}
function onGesturePinch() {
  if (modalOpen.value) return;
  const idx = scene.value?.pickNearestToCenter() ?? -1;
  if (idx >= 0) {
    showToast(t('gesture.fired.pinch'));
    openWish(idx);
  } else {
    showToast(t('tree.noTarget'), 'warn');
  }
}
function onCameraChange(on) {
  cameraOn.value = on;
  if (!on) scene.value?.setGestureVelocity(0);
}

/* -------------------------------------------------- keyboard */
function onKey(e) {
  if (e.key === 'Escape') closeWish();
  // ← → turn the pages of a long wish first, then move to the previous / next wish
  else if (e.key === 'ArrowRight') { if (!modalRef.value?.turn(1)) step(1); }
  else if (e.key === 'ArrowLeft') { if (!modalRef.value?.turn(-1)) step(-1); }
}
const modalRef = ref(null);
const onResize = () => (isNarrow.value = window.innerWidth <= 1100);

/* -------------------------------------------------- data */
async function load() {
  loading.value = true;
  const res = await fetchWishes();
  wishes.value = res.wishes;
  demo.value = res.demo;
  loading.value = false;
  scene.value?.setWishes(wishes.value);
  await nextTick();
  focusFromQuery();
}

function focusFromQuery() {
  const id = route.query.wish;
  if (!id) return;
  const idx = wishes.value.findIndex((w) => w._id === id);
  if (idx >= 0) setTimeout(() => openWish(idx), 900); // let the drop-in animation play first
  else showToast(t('tree.notFound'), 'warn');
}

watch(() => route.query.wish, (id) => id && focusFromQuery());
watch(isLowSpec, (low) => scene.value?.setLowSpec(low));

onMounted(() => {
  scene.value = new ChristmasScene(sceneEl.value, {
    onOrnamentClick: (i) => {
      slideDir.value = 'next';
      openWish(i);
    },
    onBackgroundClick: () => closeWish(),
    onHover: (info) => (hover.value = modalOpen.value ? null : info),
    onFps: (fps) => {
      if (reportFps(fps)) showToast(t('perf.switched'), 'warn');
    },
  }, { lowSpec: isLowSpec.value });
  resetFpsMonitor();
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  load();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  clearTimeout(toastTimer);
  scene.value?.dispose();
  scene.value = null;
});
</script>

<template>
  <main class="tree-view">
    <div ref="sceneEl" class="scene" />

    <!-- loading veil -->
    <Transition name="fade">
      <div v-if="loading" class="veil">
        <div class="veil-star">★</div>
        <p>{{ t('tree.loading') }}</p>
      </div>
    </Transition>

    <!-- info bar -->
    <section class="info glass" :class="{ hidden: modalOpen && isNarrow }">
      <p class="count">
        <template v-if="wishes.length">🎁 {{ t('tree.count', { n: wishes.length }) }}</template>
        <template v-else-if="!loading">{{ t('tree.empty') }}</template>
      </p>
      <p class="hint">🖱️ {{ t('tree.mouseHint') }}</p>
      <p v-if="demo" class="demo">⚠️ {{ t('tree.demo') }}</p>
      <RouterLink to="/submit" class="btn btn-primary">{{ t('tree.makeWish') }}</RouterLink>
    </section>

    <!-- gesture crosshair (centre of screen) -->
    <div v-if="cameraOn && !modalOpen" class="crosshair" aria-hidden="true">
      <span class="ring" /><span class="dot" />
      <small>{{ t('gesture.crosshair') }}</small>
    </div>

    <!-- hover tooltip -->
    <div v-if="hoverWish && !modalOpen" class="tooltip glass" :style="{ left: hover.x + 'px', top: hover.y + 'px' }">
      <OrnamentIcon :type="hoverWish.ornamentType" :size="22" />
      <span>{{ hoverWish.nickname }}</span>
    </div>

    <!-- gesture feedback toast -->
    <Transition name="toast">
      <div v-if="toast" :key="toast.id" class="toast glass" :class="toast.kind">{{ toast.text }}</div>
    </Transition>

    <WishModal
      ref="modalRef"
      :wish="currentWish"
      :index="currentIndex"
      :total="wishes.length"
      :direction="slideDir"
      :gesture-active="cameraOn"
      @close="closeWish"
      @next="step(1)"
      @prev="step(-1)"
    />

    <GesturePanel
      :mode="gestureMode"
      :auto-collapse="modalOpen && isNarrow"
      @rotate="onGestureRotate"
      @pinch="onGesturePinch"
      @active-change="onCameraChange"
    />
  </main>
</template>

<style scoped>
.tree-view { position: fixed; inset: 0; }
.scene { position: absolute; inset: 0; cursor: grab; }
.scene:active { cursor: grabbing; }

.veil { position: absolute; inset: 0; z-index: 60; display: grid; place-content: center; text-align: center; background: radial-gradient(circle at 50% 40%, #0c1838, #03060f 70%); }
.veil-star { font-size: 64px; color: var(--gold); text-shadow: 0 0 40px rgba(255, 211, 77, .9); animation: pulse 1.4s ease-in-out infinite; }
.veil p { color: var(--text-dim); }

.info { position: fixed; left: 16px; bottom: 16px; z-index: 30; padding: 14px 16px; max-width: 360px; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.info p { margin: 0; }
.info.hidden { opacity: 0; pointer-events: none; transform: translateY(-8px); }
.info { transition: opacity .25s, transform .25s; }
.count { font-weight: 600; }
.hint { font-size: 12.5px; color: var(--text-dim); }
.demo { font-size: 12px; color: #ffcf7a; }
.info .btn { margin-top: 6px; }

.crosshair { position: fixed; left: 50%; top: 50%; z-index: 20; transform: translate(-50%, -50%); pointer-events: none; display: grid; place-items: center; }
.crosshair .ring { width: 64px; height: 64px; border-radius: 50%; border: 2px dashed rgba(255, 211, 77, .85); animation: spin 6s linear infinite; box-shadow: 0 0 24px rgba(255, 211, 77, .35); }
.crosshair .dot { position: absolute; width: 8px; height: 8px; border-radius: 50%; background: var(--gold); top: 28px; }
.crosshair small { margin-top: 8px; font-size: 12px; color: var(--gold); text-shadow: 0 1px 4px #000; white-space: nowrap; }

.tooltip { position: absolute; z-index: 25; transform: translate(14px, -120%); padding: 6px 10px; border-radius: 10px; display: flex; gap: 6px; align-items: center; font-size: 13px; pointer-events: none; }

.toast { position: fixed; top: 76px; left: 50%; transform: translateX(-50%); z-index: 55; padding: 10px 18px; border-radius: 999px; font-weight: 600; font-size: 15px; }
.toast.warn { color: #ffcf7a; font-weight: 500; font-size: 13.5px; }
.toast-enter-active, .toast-leave-active { transition: all .25s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, -10px) scale(.95); }

@keyframes pulse { 50% { transform: scale(.85); opacity: .7; } }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .info { left: 10px; right: 10px; bottom: auto; top: 60px; max-width: none; padding: 10px 12px; flex-direction: row; flex-wrap: wrap; align-items: center; }
  .info .hint { display: none; }
  .info .btn { margin: 0 0 0 auto; padding: 8px 14px; }
  .count { font-size: 13px; }
}
</style>
