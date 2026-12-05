<script setup lang="ts">
// Decorative scene behind the auth pages. Day in light mode, night in dark mode.
// Colors are CSS variables below, so one set of shapes serves both themes.
</script>

<template>
  <svg
    class="bs-land"
    viewBox="0 0 1200 900"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="bsl-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color: var(--l-sky1)" />
        <stop offset="0.7" style="stop-color: var(--l-sky2)" />
      </linearGradient>
      <linearGradient id="bsl-lake" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color: var(--l-lake1)" />
        <stop offset="1" style="stop-color: var(--l-lake2)" />
      </linearGradient>
      <linearGradient id="bsl-mist" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color: var(--l-sky2); stop-opacity: 0" />
        <stop offset="1" style="stop-color: var(--l-sky2); stop-opacity: 0.85" />
      </linearGradient>
      <radialGradient id="bsl-glow">
        <stop offset="0" style="stop-color: var(--l-sun); stop-opacity: 0.55" />
        <stop offset="1" style="stop-color: var(--l-sun); stop-opacity: 0" />
      </radialGradient>
      <path id="bsl-pine" d="M0-64 16-26H8l18 30H8v10h-16V4h-18l18-30h-8z" />
    </defs>

    <rect width="1200" height="900" fill="url(#bsl-sky)" />

    <g class="bsl-night">
      <g fill="var(--l-star)">
        <circle cx="120" cy="90" r="2" /><circle cx="260" cy="170" r="1.5" /><circle cx="340" cy="60" r="2.2" />
        <circle cx="470" cy="130" r="1.4" /><circle cx="560" cy="210" r="1.8" /><circle cx="640" cy="80" r="1.5" />
        <circle cx="930" cy="70" r="2" /><circle cx="1010" cy="180" r="1.5" /><circle cx="1100" cy="110" r="2.2" />
        <circle cx="200" cy="270" r="1.3" /><circle cx="1150" cy="260" r="1.4" /><circle cx="410" cy="300" r="1.2" />
        <circle cx="70" cy="200" r="1.5" /><circle cx="990" cy="320" r="1.2" /><circle cx="700" cy="160" r="1.2" />
      </g>
    </g>

    <circle cx="790" cy="230" r="190" fill="url(#bsl-glow)" />
    <circle cx="790" cy="230" r="64" fill="var(--l-sun)" />

    <g class="bsl-cloud bsl-cloud-a" fill="var(--l-cloud)">
      <path d="M180 250c0-22 20-38 44-34 8-24 48-30 64-6 26-6 46 12 44 40z" />
    </g>
    <g class="bsl-cloud bsl-cloud-b" fill="var(--l-cloud)">
      <path d="M900 190c0-16 16-28 34-24 8-20 40-22 52-4 20-4 34 10 32 28z" />
    </g>

    <g class="bsl-day" fill="none" stroke="var(--l-bird)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M520 200q10-10 18 0q8-10 18 0" />
      <path d="M566 228q7-7 13 0q6-7 13 0" />
      <path d="M498 238q6-6 11 0q5-6 11 0" />
    </g>

    <!-- Only the land takes the brand tone: sky, sun and clouds keep their colors. -->
    <g class="bsl-land">
    <path
      d="M0 560 120 440l90 60 130-130 130 110 90-60 130 100 120-120 140 100 100-60 140 80v380H0z"
      fill="var(--l-m1)"
    />
    <path
      d="M0 620 150 520l110 60 140-110 120 120 120-50 120 70 140-110 140 100 160-40v340H0z"
      fill="var(--l-m2)"
    />
    <rect y="520" width="1200" height="130" fill="url(#bsl-mist)" />

    <rect y="640" width="1200" height="260" fill="url(#bsl-lake)" />
    <g class="bsl-shimmer" stroke="var(--l-shine)" stroke-width="3" stroke-linecap="round">
      <path d="M720 668h120M690 694h70M790 700h60" />
      <path class="bsl-shimmer-b" d="M640 724h90M760 740h110M700 770h60" />
    </g>

    <path d="M0 600c140-30 300 0 460 90 60 32 100 70 140 210H0z" fill="var(--l-h1)" />
    <path d="M1200 610c-140-30-300 10-420 90-60 40-90 100-100 200h520z" fill="var(--l-h1)" />

    <g fill="var(--l-tree)">
      <use href="#bsl-pine" transform="translate(110 640) scale(.9)" />
      <use href="#bsl-pine" transform="translate(150 650) scale(1.15)" />
      <use href="#bsl-pine" transform="translate(196 660) scale(.8)" />
      <use href="#bsl-pine" transform="translate(1010 668) scale(1.05)" />
      <use href="#bsl-pine" transform="translate(1052 660) scale(.8)" />
    </g>

    <path d="M470 900c50-60 130-80 230-70 60 6 100 30 130 70z" fill="var(--l-sand)" />
    <path d="M0 730c160-30 300 10 420 90 30 25 50 50 60 80H0z" fill="var(--l-h2)" />
    <path d="M1200 750c-140-20-260 30-340 150h340z" fill="var(--l-h2)" />

    <g fill="var(--l-tree2)">
      <use href="#bsl-pine" transform="translate(60 790) scale(1.5)" />
      <use href="#bsl-pine" transform="translate(1130 820) scale(1.3)" />
    </g>
    </g>
  </svg>
</template>

<style>
/* Fixed colors below; the brand tone turns the land. */
.bs-land .bsl-land {
  filter: hue-rotate(var(--brand-shift, 0deg)) saturate(var(--brand-chroma, 1));
}
.bs-land {
  --l-sky1: #e9eedd;
  --l-sky2: #f6ead0;
  --l-sun: #f2d49a;
  --l-cloud: #fbf7ec;
  --l-bird: #5d7a68;
  --l-star: transparent;
  --l-m1: #c2cfb4;
  --l-m2: #9fb594;
  --l-lake1: #c9dacb;
  --l-lake2: #a9c2b2;
  --l-shine: #f4f2e4;
  --l-h1: #7f9e82;
  --l-h2: #557a62;
  --l-tree: #3f6350;
  --l-tree2: #2c4b3c;
  --l-sand: #e6d3a9;
  display: block;
  width: 100%;
  height: 100%;
}
.dark .bs-land {
  --l-sky1: #0d1f19;
  --l-sky2: #1d3a2f;
  --l-sun: #ece4c6;
  --l-cloud: #2f4c40;
  --l-star: #e9e3c8;
  --l-m1: #22413a;
  --l-m2: #1a352d;
  --l-lake1: #1b3a30;
  --l-lake2: #102720;
  --l-shine: #6f9483;
  --l-h1: #153028;
  --l-h2: #0f251e;
  --l-tree: #0c1d17;
  --l-tree2: #081612;
  --l-sand: #2c3c30;
}
.bs-land .bsl-night,
.dark .bs-land .bsl-day {
  display: none;
}
.dark .bs-land .bsl-night {
  display: inline;
}
.bsl-cloud-a {
  animation: bsl-drift 46s ease-in-out infinite alternate;
}
.bsl-cloud-b {
  animation: bsl-drift 60s ease-in-out -20s infinite alternate-reverse;
}
.bsl-shimmer path {
  animation: bsl-shine 5s ease-in-out infinite alternate;
}
.bsl-shimmer .bsl-shimmer-b {
  animation-delay: -2.5s;
}
@keyframes bsl-drift {
  from { transform: translateX(-50px); }
  to { transform: translateX(70px); }
}
@keyframes bsl-shine {
  from { opacity: 0.25; }
  to { opacity: 0.9; }
}
@media (prefers-reduced-motion: reduce) {
  .bsl-cloud,
  .bsl-shimmer path {
    animation: none;
  }
}
</style>
