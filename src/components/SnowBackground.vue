<script setup>
/** Lightweight 2D-canvas snowfall + aurora glow for the submit page. */
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { isLowSpec } from '../perf.js';

const canvas = ref(null);
let raf = 0, flakes = [], ctx, w, h, dpr;

function resize() {
  dpr = Math.min(window.devicePixelRatio, 2);
  w = window.innerWidth; h = window.innerHeight;
  canvas.value.width = w * dpr; canvas.value.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = Math.round((w * h) / (isLowSpec.value ? 30000 : 9000));
  flakes = Array.from({ length: n }, () => ({
    x: Math.random() * w, y: Math.random() * h,
    r: 0.8 + Math.random() * 2.6, s: 0.3 + Math.random() * 1.1, p: Math.random() * 6.28,
  }));
}

let last = 0;
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (isLowSpec.value && t - last < 1000 / 30 - 4) return; // 30 fps cap
  last = t;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(243,238,225,0.8)';
  for (const f of flakes) {
    f.y += f.s;
    f.x += Math.sin(t / 1500 + f.p) * 0.35;
    if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
    ctx.globalAlpha = 0.35 + f.r / 4;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

onMounted(() => {
  ctx = canvas.value.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
  watch(isLowSpec, resize);
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  window.removeEventListener('resize', resize);
});
</script>

<template>
  <div class="snow-bg" aria-hidden="true">
    <div class="aurora" />
    <div class="tree-silhouette">🎄</div>
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.snow-bg { position: fixed; inset: 0; z-index: 0; background: radial-gradient(ellipse at 50% 110%, #12234a 0%, #0b1528 45%, #040810 100%); overflow: hidden; }
.aurora { position: absolute; inset: -20% -10% auto; height: 70%; background: radial-gradient(ellipse at 30% 50%, rgba(245, 215, 142, .10), transparent 60%), radial-gradient(ellipse at 70% 40%, rgba(69, 232, 207, .07), transparent 60%); filter: blur(30px); animation: drift 14s ease-in-out infinite alternate; }
.tree-silhouette { position: absolute; bottom: -4vh; left: 50%; transform: translateX(-50%); font-size: 46vh; opacity: .07; filter: blur(2px); }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
/* NB: the whole selector must sit inside :global() — Vue compiles ":global(a) .b" to just "a",
   which once made the entire page 60 % transparent in low-spec mode */
:global(html.low-spec .aurora) { animation: none; filter: none; opacity: .6; }
@keyframes drift { to { transform: translateX(6%) scale(1.1); } }
</style>
