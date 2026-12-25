<script setup>
/** Letters closed on 2026-12-24 12:00 (GMT+8); the original form is on the branch backup/admin-mongodb. */
import { useI18n } from '../i18n/index.js';
import SnowBackground from '../components/SnowBackground.vue';

const { t } = useI18n();
</script>

<template>
  <main class="submit-view">
    <SnowBackground />

    <div class="wrap">
      <section class="card glass closed">
        <div class="closed-mark" aria-hidden="true">✉</div>
        <h1>{{ t('submit.closedTitle') }}</h1>
        <p class="sub">{{ t('submit.closedDesc') }}</p>
        <div class="actions">
          <button class="btn btn-gold" @click="$router.push('/')">{{ t('submit.backToTree') }}</button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.submit-view { position: fixed; inset: 0; overflow-y: auto; }
.wrap { position: relative; z-index: 1; min-height: 100%; display: grid; place-items: center; padding: 84px 16px 32px; }
.card { width: min(560px, 100%); padding: 30px 28px; position: relative; overflow: hidden; }
.card::before { content: ''; position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
  background: radial-gradient(circle at 0 0, rgba(245, 215, 142, .12), transparent 45%), radial-gradient(circle at 100% 100%, rgba(69, 232, 207, .08), transparent 45%); }
.card > * { position: relative; }
h1 { margin: 0 0 6px; font: 400 29px/1.3 var(--serif); color: #f0d69c; text-align: center; letter-spacing: .02em; }
.sub { margin: 0 0 22px; text-align: center; color: var(--text-dim); font-size: 14px; }
.closed { text-align: center; }
.closed-mark { font-size: 40px; line-height: 1; color: var(--gold); margin-bottom: 14px; }
.closed .sub { margin-bottom: 22px; }
.actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
@media (max-width: 480px) {
  .card { padding: 22px 16px; }
  h1 { font-size: 22px; }
}
</style>
