<script setup>
import { ref, reactive, computed, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from '../i18n/index.js';
import { createWish, uploadPhoto, ApiError } from '../api/wishes.js';
import { compressPhoto } from '../photo/compress.js';
import OrnamentIcon from '../components/OrnamentIcon.vue';
import SnowBackground from '../components/SnowBackground.vue';
import { ORNAMENT_TYPES, ORNAMENT_COLORS, LIMITS, POLAROID } from '../constants.js';

const { t } = useI18n();
const router = useRouter();

const form = reactive({ nickname: '', message: '', ornamentType: 'gold_bell', website: '' });
const errors = reactive({ nickname: '', message: '', ornamentType: '', photo: '', general: '' });
const submitting = ref(false);
const phase = ref(''); // '' | 'uploading' | 'submitting'

/* ---------- polaroid photo: compressed in the browser, uploaded on submit */
const kind = ref('photo'); // 'photo' (polaroid) | 'prop' (3D ornament)
const photo = reactive({ blob: null, preview: '', reading: false });
let uploaded = null; // { blob, result } — so a failed submit doesn't upload the same photo twice

async function onPickPhoto(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  photo.reading = true;
  errors.photo = '';
  try {
    const { blob } = await compressPhoto(file);
    if (photo.preview) URL.revokeObjectURL(photo.preview);
    photo.blob = blob;
    photo.preview = URL.createObjectURL(blob);
  } catch {
    errors.photo = 'photo_invalid';
  } finally {
    photo.reading = false;
  }
}
function clearPhoto() {
  if (photo.preview) URL.revokeObjectURL(photo.preview);
  photo.blob = null;
  photo.preview = '';
  uploaded = null;
}
onBeforeUnmount(clearPhoto);
const result = ref(null); // { wish, demo }

const len = (s) => Array.from(s).length;
const nickLen = computed(() => len(form.nickname));
const msgLen = computed(() => len(form.message));

function validate() {
  errors.nickname = !form.nickname.trim() ? 'required' : nickLen.value > LIMITS.nickname ? 'too_long' : '';
  errors.message = len(form.message.trim()) < 2 ? 'required' : msgLen.value > LIMITS.message ? 'too_long' : '';
  errors.ornamentType = kind.value === 'prop' && !ORNAMENT_TYPES.includes(form.ornamentType) ? 'invalid' : '';
  errors.photo = kind.value === 'photo' && !photo.blob ? 'photo_required' : '';
  return !errors.nickname && !errors.message && !errors.ornamentType && !errors.photo;
}

async function submit() {
  errors.general = '';
  if (!validate() || submitting.value) return;
  submitting.value = true;
  try {
    let uploadedPhoto = null;
    if (kind.value === 'photo') {
      if (uploaded?.blob !== photo.blob) {
        phase.value = 'uploading';
        uploaded = { blob: photo.blob, result: await uploadPhoto(photo.blob) };
      }
      uploadedPhoto = uploaded.result;
    }
    phase.value = 'submitting';
    result.value = await createWish({
      nickname: form.nickname.trim(),
      message: form.message.trim(),
      ornamentType: kind.value === 'photo' ? POLAROID : form.ornamentType,
      photo: uploadedPhoto,
      website: form.website,
    });
    result.value.preview = photo.preview;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'validation') {
      Object.assign(errors, { nickname: e.fields.nickname || '', message: e.fields.message || '', ornamentType: e.fields.ornamentType || '' });
      if (e.fields.photo) {
        errors.photo = 'upload_failed';
        uploaded = null; // signature rejected: upload again next time
      }
      if (e.fields.body) errors.general = e.fields.body;
    } else if (e instanceof ApiError && e.code === 'photo_invalid') {
      errors.photo = 'photo_invalid';
    } else {
      errors.general = e instanceof ApiError ? e.code : 'network';
    }
  } finally {
    submitting.value = false;
    phase.value = '';
  }
}

function viewMine() {
  // a wish waiting for review is not on the tree yet: just go back to the tree
  if (result.value.pending) router.push('/');
  else router.push({ path: '/', query: { wish: result.value.wish._id } });
}
function another() {
  result.value = null;
  form.message = '';
  clearPhoto();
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
            <legend class="label">{{ t('submit.kind') }}</legend>
            <div class="kinds">
              <label class="kind" :class="{ selected: kind === 'photo' }">
                <input v-model="kind" type="radio" name="kind" value="photo" class="sr-only" />
                <OrnamentIcon type="polaroid" :size="40" />
                <span><b>{{ t('submit.kindPhoto') }}</b><small>{{ t('submit.kindPhotoDesc') }}</small></span>
              </label>
              <label class="kind" :class="{ selected: kind === 'prop' }">
                <input v-model="kind" type="radio" name="kind" value="prop" class="sr-only" />
                <OrnamentIcon type="gold_bell" :size="40" />
                <span><b>{{ t('submit.kindProp') }}</b><small>{{ t('submit.kindPropDesc') }}</small></span>
              </label>
            </div>
          </fieldset>

          <div v-if="kind === 'photo'" class="field photo-field">
            <span class="label">{{ t('submit.photo') }}</span>
            <div class="polaroid-row">
              <label class="polaroid" :class="{ empty: !photo.preview, invalid: errors.photo }">
                <input type="file" accept="image/*" class="sr-only" :disabled="photo.reading || submitting" @change="onPickPhoto" />
                <span class="window">
                  <img v-if="photo.preview" :src="photo.preview" alt="" />
                  <span v-else class="pick">{{ photo.reading ? t('submit.photoReading') : '＋ ' + t('submit.photoPick') }}</span>
                </span>
                <span class="caption">{{ form.nickname.trim() || t('submit.nicknamePh') }}</span>
              </label>
              <div class="photo-side">
                <label v-if="photo.preview" class="btn change">
                  <input type="file" accept="image/*" class="sr-only" :disabled="photo.reading || submitting" @change="onPickPhoto" />
                  {{ t('submit.photoChange') }}
                </label>
                <small class="dim">{{ t('submit.photoHint') }}</small>
              </div>
            </div>
            <small v-if="errors.photo" class="err">{{ t('submit.err.' + errors.photo) }}</small>
          </div>

          <fieldset v-else class="field">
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
            {{ phase === 'uploading' ? t('submit.uploading') : submitting ? t('submit.submitting') : t('submit.submit') }}
          </button>
        </form>

        <!-- ===== success ===== -->
        <section v-else key="ok" class="card glass success">
          <div class="burst" aria-hidden="true">
            <i v-for="n in 14" :key="n" :style="{ '--i': n }" />
          </div>
          <div v-if="result.wish.ornamentType === POLAROID" class="hanging">
            <span class="polaroid mini">
              <span class="window"><img :src="result.preview || result.wish.photo?.src" alt="" /></span>
              <span class="caption">{{ result.wish.nickname }}</span>
            </span>
          </div>
          <div v-else class="hanging"><OrnamentIcon :type="result.wish.ornamentType" :size="96" /></div>
          <div class="check">✓</div>
          <h1>{{ result.pending ? t('submit.pendingTitle') : t('submit.successTitle') }}</h1>
          <p class="sub">{{ result.pending ? t('submit.pendingDesc') : t('submit.successDesc') }}</p>
          <p v-if="result.demo" class="demo">{{ t('submit.demoSaved') }}</p>

          <div class="preview">
            <p><b>中文</b>{{ result.wish.content.zh }}</p>
            <p><b>EN</b>{{ result.wish.content.en }}</p>
            <p><b>ไทย</b>{{ result.wish.content.th }}</p>
          </div>

          <div class="actions">
            <button class="btn btn-gold" @click="viewMine">{{ result.pending ? t('submit.backToTree') : t('submit.viewMine') }}</button>
            <button class="btn" @click="another">{{ t('submit.another') }}</button>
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
  background: radial-gradient(circle at 0 0, rgba(234, 201, 130, .12), transparent 45%), radial-gradient(circle at 100% 100%, rgba(47, 128, 86, .22), transparent 45%); }
.card > * { position: relative; }
h1 { margin: 0 0 6px; font: 400 29px/1.3 var(--serif); color: #f0d69c; text-align: center; letter-spacing: .02em; }
.sub { margin: 0 0 22px; text-align: center; color: var(--text-dim); font-size: 14px; }

.field { display: block; margin: 0 0 16px; border: 0; padding: 0; }
.label { display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; margin-bottom: 7px; padding: 0; }
.label em { font-style: normal; font-weight: 400; font-size: 12px; color: var(--text-dim); }
input:not(.sr-only):not(.hp), textarea {
  width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--glass-border);
  background: rgba(0, 0, 0, .25); outline: none; transition: border-color .2s, box-shadow .2s; resize: vertical;
}
input:focus, textarea:focus { border-color: var(--gold); box-shadow: 0 0 0 3px rgba(234, 201, 130, .2); }
.invalid { border-color: #ff6b6b !important; }
.err { color: #ff9a9a; font-size: 12.5px; display: block; margin-top: 5px; }
.err.general { text-align: center; }
.hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }

.kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.kind {
  display: flex; gap: 10px; align-items: center; padding: 12px; border-radius: 14px; cursor: pointer;
  background: rgba(255, 255, 255, .04); border: 1px solid var(--glass-border); transition: .2s;
}
.kind span { display: flex; flex-direction: column; gap: 2px; }
.kind b { font-size: 14px; font-weight: 600; }
.kind small { font-size: 11.5px; color: var(--text-dim); line-height: 1.35; }
.kind:hover { background: rgba(234, 201, 130, .08); }
.kind.selected { border-color: var(--gold); background: rgba(234, 201, 130, .14); box-shadow: 0 0 22px rgba(234, 201, 130, .18); }
.kind:focus-within { outline: 2px solid var(--gold); outline-offset: 2px; }

.polaroid-row { display: flex; gap: 16px; align-items: flex-start; }
.polaroid {
  flex: 0 0 auto; display: flex; flex-direction: column; width: 150px; padding: 10px 10px 0; cursor: pointer;
  background: #a78452; border-radius: 3px; box-shadow: 0 10px 30px rgba(0, 0, 0, .45); transform: rotate(-2deg); transition: transform .3s var(--ease);
}
.polaroid:hover { transform: rotate(0deg) translateY(-2px); }
.polaroid.invalid { outline: 2px solid #ff9a9a; outline-offset: 3px; }
.polaroid:focus-within { outline: 2px solid var(--gold); outline-offset: 3px; }
.polaroid .window { display: grid; place-items: center; aspect-ratio: 440 / 412; background: #596158; overflow: hidden; }
.polaroid .window img { width: 100%; height: 100%; object-fit: cover; display: block; }
.polaroid .pick { font-size: 12px; color: #f3eee1; text-align: center; padding: 8px; }
.polaroid .caption { font: 17px/2.4 var(--serif); color: #25190e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.polaroid.empty .caption { opacity: .55; }
.polaroid.mini { width: 120px; cursor: default; }
.photo-side { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; padding-top: 4px; }
.photo-side .dim { color: var(--text-dim); font-size: 12px; line-height: 1.55; }
.change { cursor: pointer; padding: 8px 14px; font-size: 13px; }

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
.check { width: 46px; height: 46px; margin: 0 auto 10px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; font-weight: 700; color: #1a2115; background: linear-gradient(115deg, #f1d79b, #d7a85d); box-shadow: 0 0 30px rgba(234, 201, 130, .45); animation: pop .5s .5s cubic-bezier(.2, 1.6, .4, 1) both; }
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
  .kinds { grid-template-columns: 1fr; }
  .polaroid { width: 128px; }
  .styles { grid-template-columns: repeat(2, 1fr); }
  h1 { font-size: 22px; }
}
</style>
