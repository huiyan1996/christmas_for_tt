<script setup>
import { ref, reactive, computed } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from '../i18n/index.js';
import { createWish, ApiError } from '../api/wishes.js';
import OrnamentIcon from '../components/OrnamentIcon.vue';
import SnowBackground from '../components/SnowBackground.vue';
import { ORNAMENT_TYPES, ORNAMENT_COLORS, LIMITS } from '../constants.js';

const { t } = useI18n();
const router = useRouter();

const form = reactive({ nickname: '', message: '', ornamentType: 'gold_bell', website: '' });
const errors = reactive({ nickname: '', message: '', ornamentType: '', general: '' });
const submitting = ref(false);
const result = ref(null); // { wish, demo }

const len = (s) => Array.from(s).length;
const nickLen = computed(() => len(form.nickname));
const msgLen = computed(() => len(form.message));

function validate() {
  errors.nickname = !form.nickname.trim() ? 'required' : nickLen.value > LIMITS.nickname ? 'too_long' : '';
  errors.message = len(form.message.trim()) < 2 ? 'required' : msgLen.value > LIMITS.message ? 'too_long' : '';
  errors.ornamentType = ORNAMENT_TYPES.includes(form.ornamentType) ? '' : 'invalid';
  return !errors.nickname && !errors.message && !errors.ornamentType;
}

async function submit() {
  errors.general = '';
  if (!validate() || submitting.value) return;
  submitting.value = true;
  try {
    result.value = await createWish({
      nickname: form.nickname.trim(),
      message: form.message.trim(),
      ornamentType: form.ornamentType,
      website: form.website,
    });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'validation') {
      Object.assign(errors, { nickname: e.fields.nickname || '', message: e.fields.message || '', ornamentType: e.fields.ornamentType || '' });
      if (e.fields.body) errors.general = e.fields.body;
    } else {
      errors.general = e instanceof ApiError ? e.code : 'network';
    }
  } finally {
    submitting.value = false;
  }
}

function viewMine() {
  router.push({ path: '/', query: { wish: result.value.wish._id } });
}
function another() {
  result.value = null;
  form.message = '';
}
</script>

<template>
  <main class="submit-view">
    <SnowBackground />

    <div class="wrap">
      <Transition name="flip" mode="out-in">
        <!-- ===== form ===== -->
        <form v-if="!result" key="form" class="card glass" novalidate @submit.prevent="submit">
          <h1>{{ t('submit.title') }}</h1>
          <p class="sub">{{ t('submit.subtitle') }}</p>

          <label class="field">
            <span class="label">{{ t('submit.nickname') }} <em>{{ nickLen }}/{{ LIMITS.nickname }}</em></span>
            <input v-model="form.nickname" :maxlength="LIMITS.nickname" :placeholder="t('submit.nicknamePh')" autocomplete="nickname" :class="{ invalid: errors.nickname }" @input="errors.nickname = ''" />
            <small v-if="errors.nickname" class="err">{{ t('submit.err.' + errors.nickname) }}</small>
          </label>

          <label class="field">
            <span class="label">{{ t('submit.message') }} <em v-if="msgLen">{{ msgLen }}</em></span>
            <textarea v-model="form.message" rows="5" :placeholder="t('submit.messagePh')" :class="{ invalid: errors.message }" @input="errors.message = ''" />
            <small v-if="errors.message" class="err">{{ t('submit.err.' + errors.message) }}</small>
          </label>

          <!-- honeypot (hidden from humans) -->
          <input v-model="form.website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true" name="website" />

          <fieldset class="field">
            <legend class="label">{{ t('submit.style') }}</legend>
            <div class="styles">
              <label
                v-for="type in ORNAMENT_TYPES"
                :key="type"
                class="style"
                :class="{ selected: form.ornamentType === type }"
                :style="{ '--accent': ORNAMENT_COLORS[type] }"
              >
                <input v-model="form.ornamentType" type="radio" name="ornament" :value="type" class="sr-only" />
                <OrnamentIcon :type="type" :size="46" />
                <span>{{ t('ornaments.' + type) }}</span>
              </label>
            </div>
            <small v-if="errors.ornamentType" class="err">{{ t('submit.err.invalid') }}</small>
          </fieldset>

          <p v-if="errors.general" class="err general">{{ t('submit.err.' + errors.general) }}</p>

          <button class="btn btn-primary submit" type="submit" :disabled="submitting">
            <span v-if="submitting" class="spinner" />
            {{ submitting ? t('submit.submitting') : '🎄 ' + t('submit.submit') }}
          </button>
        </form>

        <!-- ===== success ===== -->
        <section v-else key="ok" class="card glass success">
          <div class="burst" aria-hidden="true">
            <i v-for="n in 14" :key="n" :style="{ '--i': n }" />
          </div>
          <div class="hanging"><OrnamentIcon :type="result.wish.ornamentType" :size="96" /></div>
          <div class="check">✓</div>
          <h1>{{ t('submit.successTitle') }}</h1>
          <p class="sub">{{ t('submit.successDesc') }}</p>
          <p v-if="result.demo" class="demo">{{ t('submit.demoSaved') }}</p>

          <div class="preview">
            <p><b>中文</b>{{ result.wish.content.zh }}</p>
            <p><b>EN</b>{{ result.wish.content.en }}</p>
            <p><b>ไทย</b>{{ result.wish.content.th }}</p>
          </div>

          <div class="actions">
            <button class="btn btn-gold" @click="viewMine">🎄 {{ t('submit.viewMine') }}</button>
            <button class="btn" @click="another">✨ {{ t('submit.another') }}</button>
          </div>
        </section>
      </Transition>
    </div>
  </main>
</template>

<style scoped>
.submit-view { position: fixed; inset: 0; overflow-y: auto; }
.wrap { position: relative; z-index: 1; min-height: 100%; display: grid; place-items: center; padding: 84px 16px 32px; }
.card { width: min(560px, 100%); padding: 30px 28px; position: relative; overflow: hidden; }
.card::before { content: ''; position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
  background: radial-gradient(circle at 0 0, rgba(224, 40, 60, .25), transparent 45%), radial-gradient(circle at 100% 100%, rgba(31, 157, 85, .25), transparent 45%); }
.card > * { position: relative; }
h1 { margin: 0 0 6px; font-size: 26px; text-align: center; }
.sub { margin: 0 0 22px; text-align: center; color: var(--text-dim); font-size: 14px; }

.field { display: block; margin: 0 0 16px; border: 0; padding: 0; }
.label { display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; margin-bottom: 7px; padding: 0; }
.label em { font-style: normal; font-weight: 400; font-size: 12px; color: var(--text-dim); }
input:not(.sr-only):not(.hp), textarea {
  width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--glass-border);
  background: rgba(0, 0, 0, .25); outline: none; transition: border-color .2s, box-shadow .2s; resize: vertical;
}
input:focus, textarea:focus { border-color: var(--gold); box-shadow: 0 0 0 3px rgba(255, 211, 77, .2); }
.invalid { border-color: #ff6b6b !important; }
.err { color: #ff9a9a; font-size: 12.5px; display: block; margin-top: 5px; }
.err.general { text-align: center; }
.hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }

.styles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.style {
  display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 6px; border-radius: 14px; cursor: pointer;
  background: rgba(255, 255, 255, .05); border: 1px solid var(--glass-border); font-size: 12.5px; text-align: center; transition: .2s;
}
.style:hover { background: rgba(255, 255, 255, .1); transform: translateY(-2px); }
.style.selected { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, transparent); box-shadow: 0 0 22px color-mix(in srgb, var(--accent) 40%, transparent); }
.style.selected :deep(svg) { animation: swing 1.6s ease-in-out infinite; transform-origin: top center; }
.style:focus-within { outline: 2px solid var(--gold); outline-offset: 2px; }

.submit { width: 100%; padding: 14px; font-size: 16px; margin-top: 4px; }
.spinner { width: 16px; height: 16px; border: 2px solid rgba(255, 255, 255, .35); border-top-color: #fff; border-radius: 50%; animation: spin .8s linear infinite; }

/* success */
.success { text-align: center; }
.hanging { display: grid; place-items: center; margin: 0 auto 6px; animation: drop .9s cubic-bezier(.2, 1.4, .4, 1) both, swing 2.6s 0.9s ease-in-out infinite; transform-origin: top center; }
.hanging::before { content: ''; display: block; width: 2px; height: 30px; background: linear-gradient(transparent, var(--gold)); }
.check { width: 46px; height: 46px; margin: 0 auto 10px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; font-weight: 700; color: #0b3d20; background: #3ddc84; box-shadow: 0 0 30px rgba(61, 220, 132, .6); animation: pop .5s .5s cubic-bezier(.2, 1.6, .4, 1) both; }
.demo { font-size: 12.5px; color: #ffcf7a; margin: -12px 0 14px; }
.preview { max-height: 240px; overflow-y: auto; text-align: left; background: rgba(0, 0, 0, .22); border-radius: 12px; padding: 10px 14px; margin-bottom: 18px; font-size: 14px; }
.preview p { margin: 6px 0; display: flex; gap: 10px; white-space: pre-wrap; word-break: break-word; }
.preview b { flex: 0 0 38px; color: var(--gold); font-size: 12px; padding-top: 2px; }
.actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
.burst { position: absolute; left: 50%; top: 90px; pointer-events: none; }
.burst i { position: absolute; width: 8px; height: 8px; border-radius: 2px; background: hsl(calc(var(--i) * 47), 90%, 62%);
  animation: burst 1.2s .3s cubic-bezier(.1, .8, .3, 1) both; --a: calc(var(--i) * 25.7deg); }

.flip-enter-active, .flip-leave-active { transition: all .4s ease; }
.flip-enter-from { opacity: 0; transform: rotateY(-25deg) scale(.95); }
.flip-leave-to { opacity: 0; transform: rotateY(25deg) scale(.95); }

@keyframes swing { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg); } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes drop { from { transform: translateY(-120px); opacity: 0; } }
@keyframes pop { from { transform: scale(0); } }
@keyframes burst {
  from { transform: rotate(var(--a)) translateY(0) scale(1); opacity: 1; }
  to { transform: rotate(var(--a)) translateY(-150px) scale(.3) rotate(200deg); opacity: 0; }
}
@media (max-width: 480px) {
  .card { padding: 22px 16px; }
  .styles { grid-template-columns: repeat(2, 1fr); }
  h1 { font-size: 22px; }
}
</style>
