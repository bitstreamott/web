<script setup lang="ts">
// Small flat scenes for the welcome steps, drawn in the palette of the auth landscape
// (components/auth/LandscapeArt.vue) so the cards feel like part of the same place.
// Decorative only: the card text says everything the picture shows.
export type WelcomeArt = 'security' | 'protocols' | 'performance' | 'improvements' | 'ease' | 'modules' | 'free'
defineProps<{ kind: WelcomeArt }>()
</script>

<template>
  <svg class="bs-wart" viewBox="0 0 160 112" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="80" cy="100" rx="70" ry="9" fill="var(--w-ground)" />

    <g v-if="kind === 'security'">
      <path d="M80 10 122 24v30c0 26-17 42-42 50-25-8-42-24-42-50V24z" fill="var(--w-deep)" />
      <path d="M80 22 110 32v22c0 18-12 30-30 36-18-6-30-18-30-36V32z" fill="var(--w-mid)" />
      <circle cx="80" cy="52" r="9" fill="var(--w-cream)" />
      <path d="M76 56h8l3 18H73z" fill="var(--w-cream)" />
      <circle cx="128" cy="22" r="5" fill="var(--w-sun)" />
    </g>

    <g v-else-if="kind === 'protocols'">
      <circle cx="26" cy="54" r="15" fill="var(--w-sun)" />
      <g fill="none" stroke-width="5" stroke-linecap="round">
        <path d="M40 46c24-14 46 10 70-4" stroke="var(--w-deep)" />
        <path d="M41 55c24-4 46 4 69 0" stroke="var(--w-mid)" />
        <path d="M40 64c24 14 46-10 70 4" stroke="var(--w-light)" />
      </g>
      <rect x="110" y="32" width="38" height="44" rx="6" fill="var(--w-deep)" />
      <rect x="115" y="37" width="28" height="28" rx="3" fill="var(--w-cream)" />
      <path d="M126 45v12l9-6z" fill="var(--w-deep)" />
      <rect x="122" y="80" width="14" height="5" rx="2" fill="var(--w-mid)" />
    </g>

    <g v-else-if="kind === 'performance'">
      <path d="M22 30v48c0 7 14 12 32 12s32-5 32-12V30" fill="var(--w-mid)" />
      <path d="M22 54c0 7 14 12 32 12s32-5 32-12" fill="none" stroke="var(--w-cream)" stroke-width="3" />
      <ellipse cx="54" cy="30" rx="32" ry="12" fill="var(--w-deep)" />
      <path d="M100 82a28 28 0 0 1 48-20" fill="none" stroke="var(--w-light)" stroke-width="8" stroke-linecap="round" />
      <path d="M100 82a28 28 0 0 1 9-21" fill="none" stroke="var(--w-deep)" stroke-width="8" stroke-linecap="round" />
      <path d="m126 80 16-22" stroke="var(--w-deep)" stroke-width="4" stroke-linecap="round" />
      <circle cx="126" cy="80" r="6" fill="var(--w-sun)" />
    </g>

    <g v-else-if="kind === 'improvements'">
      <g stroke="var(--w-mid)" stroke-width="3" fill="none">
        <path d="M80 30 40 66M80 30v36" />
        <path d="M80 30l36 30" stroke-dasharray="4 5" />
      </g>
      <circle cx="80" cy="26" r="12" fill="var(--w-deep)" />
      <circle cx="40" cy="70" r="10" fill="var(--w-mid)" />
      <circle cx="80" cy="70" r="10" fill="var(--w-mid)" />
      <circle cx="116" cy="62" r="10" fill="none" stroke="var(--w-mid)" stroke-width="2.5" stroke-dasharray="3 4" />
      <g transform="rotate(-8 128 44)">
        <circle cx="128" cy="44" r="10" fill="var(--w-sun)" />
        <path d="M134 50l10 14 3-6 6-1z" fill="var(--w-deep)" />
      </g>
    </g>

    <g v-else-if="kind === 'ease'">
      <path d="M80 34c-14-8-34-10-50-6v58c16-4 36-2 50 6z" fill="var(--w-cream)" stroke="var(--w-deep)" stroke-width="3" stroke-linejoin="round" />
      <path d="M80 34c14-8 34-10 50-6v58c-16-4-36-2-50 6z" fill="var(--w-cream)" stroke="var(--w-deep)" stroke-width="3" stroke-linejoin="round" />
      <path d="M40 74c8-14 18 0 26-12" fill="none" stroke="var(--w-mid)" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round" />
      <path d="M94 50h24M94 60h18M94 70h22" stroke="var(--w-light)" stroke-width="4" stroke-linecap="round" />
      <path d="M66 62V40" stroke="var(--w-deep)" stroke-width="2.5" />
      <path d="M66 40h12l-4 5 4 5H66z" fill="var(--w-sun)" />
    </g>

    <g v-else-if="kind === 'modules'">
      <rect x="34" y="50" width="28" height="28" rx="6" fill="var(--w-deep)" />
      <rect x="66" y="50" width="28" height="28" rx="6" fill="var(--w-mid)" />
      <rect x="34" y="18" width="28" height="28" rx="6" fill="var(--w-mid)" />
      <rect x="66" y="18" width="28" height="28" rx="6" fill="none" stroke="var(--w-mid)" stroke-width="2.5" stroke-dasharray="4 4" />
      <g transform="rotate(10 120 30)">
        <rect x="106" y="16" width="28" height="28" rx="6" fill="var(--w-sun)" />
        <circle cx="120" cy="30" r="5" fill="var(--w-deep)" />
      </g>
      <path d="M100 40q-4 4-2 10" fill="none" stroke="var(--w-deep)" stroke-width="2.5" stroke-linecap="round" />
    </g>

    <g v-else>
      <circle cx="80" cy="62" r="22" fill="var(--w-sun)" />
      <path d="M10 98 46 60l24 18 26-26 30 26 24-14v34z" fill="var(--w-mid)" />
      <path d="M10 104c30-18 60-18 90-8 20 6 34 4 50-2v8H10z" fill="var(--w-deep)" />
      <path d="M80 24c-4-6-14-4-12 4 1 5 12 11 12 11s11-6 12-11c2-8-8-10-12-4" fill="var(--w-deep)" />
    </g>
  </svg>
</template>

<style>
.bs-wart {
  --w-deep: #2f5a45;
  --w-mid: #7f9e82;
  --w-light: #c2cfb4;
  --w-sun: #e9c47e;
  --w-cream: #fbf7ec;
  --w-ground: #e6dfc8;
  display: block;
}
.dark .bs-wart {
  --w-deep: #9cc3ac;
  --w-mid: #4f7a64;
  --w-light: #2f5144;
  --w-sun: #ece4c6;
  --w-cream: #15291f;
  --w-ground: #1c3329;
}
</style>
