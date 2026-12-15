<script setup>
defineProps({ type: { type: String, required: true }, size: { type: Number, default: 40 } });
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 64 64" class="orn-icon" aria-hidden="true">
    <defs>
      <radialGradient id="g-gold" cx="35%" cy="30%"><stop offset="0" stop-color="#fff4c2" /><stop offset=".5" stop-color="#ffc83d" /><stop offset="1" stop-color="#a86d00" /></radialGradient>
      <radialGradient id="g-red" cx="35%" cy="30%"><stop offset="0" stop-color="#ffb3b3" /><stop offset=".45" stop-color="#e0142c" /><stop offset="1" stop-color="#6b0010" /></radialGradient>
      <radialGradient id="g-star" cx="50%" cy="45%"><stop offset="0" stop-color="#ffffff" /><stop offset=".5" stop-color="#fff27a" /><stop offset="1" stop-color="#ffb300" /></radialGradient>
      <linearGradient id="g-ice" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" /><stop offset="1" stop-color="#4fc3ff" /></linearGradient>
      <pattern id="p-cane" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="10" height="10" fill="#fff" /><rect width="5" height="10" fill="#e0142c" /></pattern>
    </defs>

    <g v-if="type === 'gold_bell'">
      <path d="M32 10c-9 0-13 8-13 18 0 8-3 13-8 17h42c-5-4-8-9-8-17 0-10-4-18-13-18z" fill="url(#g-gold)" />
      <circle cx="32" cy="50" r="5" fill="#c98a00" />
      <path d="M24 9c-6-3-10 1-8 4 3 3 8 0 8-4zm16 0c6-3 10 1 8 4-3 3-8 0-8-4z" fill="#c8102e" />
    </g>
    <g v-else-if="type === 'red_ball'">
      <rect x="27" y="6" width="10" height="7" rx="2" fill="#e8c25a" />
      <circle cx="32" cy="36" r="22" fill="url(#g-red)" />
      <path d="M11 36h42" stroke="#ffd34d" stroke-width="3" />
      <ellipse cx="24" cy="27" rx="6" ry="3.5" fill="#fff" opacity=".45" transform="rotate(-30 24 27)" />
    </g>
    <g v-else-if="type === 'glowing_star'">
      <circle cx="32" cy="33" r="26" fill="#fff27a" opacity=".18" />
      <path d="M32 6l7.6 16.4 17.9 2-13.3 12.1 3.7 17.6L32 45.2 16.1 54.1l3.7-17.6L6.5 24.4l17.9-2z" fill="url(#g-star)" stroke="#ffd34d" stroke-width="1.5" />
    </g>
    <g v-else-if="type === 'gingerbread'">
      <path d="M32 6a9 9 0 0 1 6 15.7l12 .8c5 .4 5 7-0 7.4L41 30l2 9 7 11c3 4-3 8-6 4l-12-13-12 13c-3 4-9 0-6-4l7-11 2-9-9-.1c-5-.4-5-7 0-7.4l12-.8A9 9 0 0 1 32 6z" fill="#b8692e" stroke="#7a3f12" stroke-width="1.2" />
      <circle cx="28.5" cy="13" r="1.6" fill="#fff" /><circle cx="35.5" cy="13" r="1.6" fill="#fff" />
      <path d="M28 17q4 3 8 0" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" />
      <circle cx="32" cy="27" r="1.8" fill="#fff" /><circle cx="32" cy="33" r="1.8" fill="#e0142c" /><circle cx="32" cy="39" r="1.8" fill="#fff" />
    </g>
    <g v-else-if="type === 'polaroid'">
      <g transform="rotate(-6 32 32)">
        <rect x="13" y="8" width="38" height="47" rx="2" fill="#e2bf6e" />
        <rect x="17" y="12" width="30" height="28" fill="#2f5a44" />
        <path d="M17 40l9-10 6 6 5-4 10 8z" fill="#eac982" opacity=".85" />
        <circle cx="40" cy="19" r="3" fill="#f3eee1" opacity=".9" />
        <path d="M19 47h18" stroke="#25190e" stroke-width="2" stroke-linecap="round" opacity=".55" />
      </g>
    </g>
    <g v-else-if="type === 'candy_cane'">
      <path d="M38 58V22a8 8 0 0 0-16 0v4" fill="none" stroke="url(#p-cane)" stroke-width="9" stroke-linecap="round" />
    </g>
    <g v-else>
      <g stroke="url(#g-ice)" stroke-width="3.2" stroke-linecap="round" fill="none">
        <g v-for="a in [0, 60, 120, 180, 240, 300]" :key="a" :transform="`rotate(${a} 32 32)`">
          <path d="M32 32V6M32 15l-6-6M32 15l6-6M32 23l-5-4M32 23l5-4" />
        </g>
      </g>
      <circle cx="32" cy="32" r="4" fill="#d8f4ff" />
    </g>
  </svg>
</template>

<style scoped>
.orn-icon { display: block; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, .35)); }
</style>
