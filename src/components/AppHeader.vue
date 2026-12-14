<script setup>
import { computed } from 'vue';
import { useI18n } from '../i18n/index.js';
import { qualitySetting, isLowSpec, cycleQuality } from '../perf.js';
import { musicOn, playing, currentTrack, toggleMusic, next as nextTrack } from '../music.js';
const { t, locale, setLocale, LOCALES } = useI18n();

const qualityLabel = computed(() =>
  qualitySetting.value === 'auto' && isLowSpec.value ? t('perf.autoLow') : t('perf.' + qualitySetting.value)
);

const musicTitle = computed(() =>
  musicOn.value
    ? (playing.value ? t('music.nowPlaying', { title: currentTrack.value.title, by: currentTrack.value.performer }) + '\n' : '') + t('music.turnOff')
    : t('music.turnOn')
);
</script>

<template>
  <header class="app-header">
    <RouterLink to="/" class="brand">
      <span class="brand-star">★</span>
      <span class="brand-text">{{ t('brand') }}</span>
    </RouterLink>

    <nav class="nav glass">
      <RouterLink to="/" class="nav-link" exact-active-class="active">🎄 <span>{{ t('nav.tree') }}</span></RouterLink>
      <RouterLink to="/submit" class="nav-link" active-class="active">✍️ <span>{{ t('nav.submit') }}</span></RouterLink>
    </nav>

    <div class="music glass" :class="{ on: musicOn, playing }">
      <button
        class="m-toggle"
        data-music-toggle
        :aria-pressed="musicOn"
        :aria-label="musicOn ? t('music.turnOff') : t('music.turnOn')"
        :title="musicTitle"
        @click="toggleMusic"
      >
        <span v-if="musicOn" class="eq" aria-hidden="true"><i /><i /><i /><i /></span>
        <span v-else class="m-off" aria-hidden="true">🔇</span>
        <span class="m-txt">{{ musicOn ? (playing ? currentTrack.title : t('music.waiting')) : t('music.label') }}</span>
      </button>
      <button v-if="musicOn && playing" class="m-next" data-music-toggle :title="t('music.next')" :aria-label="t('music.next')" @click="nextTrack">⏭</button>
    </div>

    <button class="quality glass" :class="{ low: isLowSpec }" :title="t('perf.hint')" @click="cycleQuality">
      <span class="q-ico">{{ isLowSpec ? '🔋' : '✨' }}</span>
      <span class="q-txt">{{ t('perf.label') }}: {{ qualityLabel }}</span>
    </button>

    <div class="lang glass" role="group" aria-label="Language">
      <button
        v-for="l in LOCALES"
        :key="l.code"
        :class="{ active: locale === l.code }"
        :aria-pressed="locale === l.code"
        @click="setLocale(l.code)"
      >{{ l.label }}</button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: fixed; inset: 0 0 auto 0; z-index: 50;
  display: flex; align-items: center; gap: 12px;
  padding: 14px 18px; pointer-events: none;
}
.app-header > * { pointer-events: auto; }
.brand { display: flex; align-items: center; gap: 8px; text-decoration: none; margin-right: auto; }
.brand-star { color: var(--gold); font-size: 26px; text-shadow: 0 0 18px rgba(255, 211, 77, .9); animation: twinkle 2.4s ease-in-out infinite; }
.brand-text {
  font-family: var(--font-display); font-size: 24px; font-weight: 700; letter-spacing: .5px;
  background: linear-gradient(90deg, #fff6d6, #ffd34d, #fff6d6); -webkit-background-clip: text; background-clip: text; color: transparent;
}
.nav { display: flex; padding: 4px; border-radius: 999px; gap: 2px; }
.nav-link { padding: 7px 14px; border-radius: 999px; text-decoration: none; font-size: 14px; color: var(--text-dim); transition: .2s; }
.nav-link:hover { color: var(--text); }
.nav-link.active { background: rgba(255, 255, 255, .14); color: var(--text); }
.quality { display: flex; align-items: center; gap: 6px; padding: 8px 13px; border-radius: 999px; font-size: 13px; color: var(--text-dim); border: 1px solid var(--glass-border); }
.quality:hover { color: var(--text); }
.quality.low { color: #9ff0c0; }
.music { display: flex; align-items: center; border-radius: 999px; border: 1px solid var(--glass-border); overflow: hidden; }
.music button { border: 0; background: transparent; color: var(--text-dim); font-size: 13px; }
.music button:hover { color: var(--text); }
.m-toggle { display: flex; align-items: center; gap: 8px; padding: 8px 13px; max-width: 220px; }
.music.on .m-toggle { color: #ffe9a8; }
.m-txt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m-next { padding: 8px 11px 8px 6px; font-size: 12px; }
.m-off { font-size: 14px; }
/* tiny equaliser: animates only while sound is actually playing */
.eq { display: flex; align-items: flex-end; gap: 2px; height: 14px; }
.eq i { width: 3px; height: 4px; border-radius: 1px; background: var(--gold); }
.music.playing .eq i { animation: eq 1s ease-in-out infinite; }
.music.playing .eq i:nth-child(2) { animation-delay: -.4s; }
.music.playing .eq i:nth-child(3) { animation-delay: -.7s; }
.music.playing .eq i:nth-child(4) { animation-delay: -.2s; }
@keyframes eq { 0%, 100% { height: 4px; } 50% { height: 14px; } }
.lang { display: flex; padding: 4px; border-radius: 999px; }
.lang button { border: 0; background: transparent; padding: 6px 11px; border-radius: 999px; font-size: 13px; color: var(--text-dim); }
.lang button.active { background: linear-gradient(135deg, #ffe082, #f5b82e); color: #3a2500; font-weight: 700; }
@keyframes twinkle { 50% { opacity: .65; transform: scale(.9) rotate(20deg); } }
@media (max-width: 640px) {
  .app-header { padding: 10px; gap: 6px; flex-wrap: wrap; }
  .brand-text { display: none; }
  .nav-link span { display: none; }
  .nav-link { padding: 7px 10px; }
  .q-txt, .m-txt, .m-next { display: none; }
  .m-toggle { padding: 8px 10px; }
  .quality { padding: 8px 10px; }
}
</style>
