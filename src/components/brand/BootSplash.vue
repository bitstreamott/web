<script lang="ts">
import { ref } from 'vue'

/** On while the panel opens right after login. App.vue shows the splash over everything. */
export const splashOn = ref(false)
</script>

<script setup lang="ts">
// Same splash as the first load: the .bs-splash classes live in index.html so they paint before JS.
</script>

<template>
  <div class="bs-splash" role="status" aria-label="Bitstream">
    <svg class="bs-splash-logo" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" style="fill: var(--p)" />
      <path d="M11 8v16" style="stroke: var(--pf)" stroke-width="3.5" stroke-linecap="round" />
      <circle cx="16.5" cy="18.5" r="5.5" style="stroke: var(--pf)" stroke-width="3.5" />
      <circle cx="23.25" cy="9.25" r="2.5" style="fill: var(--dot)" />
    </svg>
    <div class="bs-splash-words" aria-hidden="true">
      <span lang="en">Welcome</span><span lang="es">Bienvenido</span><span lang="pt-BR">Bem-vindo</span>
    </div>
    <div class="bs-splash-bar" aria-hidden="true"><i /></div>
  </div>
</template>
