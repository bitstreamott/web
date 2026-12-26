<script setup lang="ts">
import type { Component } from 'vue'
import { RouterLink } from 'vue-router'

/** Menu of a page with sections: on the left on desktop, a row that scrolls sideways on phones. */
defineProps<{
  label: string
  active: string
  /** With `to` the item is a link, else it emits `select`. */
  items: { id: string; label: string; icon?: Component; to?: string }[]
  /** Row at the top on desktop too. */
  top?: boolean
}>()
defineEmits<{ select: [id: string] }>()
</script>

<template>
  <nav :aria-label="label" :class="['-mx-4', top ? 'md:-mx-6 lg:-mx-8' : 'md:mx-0']">
    <ul
      :class="[
        'scrollbar-thin flex gap-1.5 overflow-x-auto px-4 pb-1',
        top
          ? 'md:px-6 lg:px-8'
          : 'md:sticky md:top-[calc(var(--sticky-top,3.5rem)+var(--page-head,0px)+0.5rem)] md:max-h-[calc(100dvh-var(--sticky-top,3.5rem)-var(--page-head,0px)-3.5rem)] md:flex-col md:overflow-y-auto md:overscroll-contain md:px-0',
      ]"
    >
      <li v-for="s in items" :key="s.id" class="shrink-0">
        <component
          :is="s.to ? RouterLink : 'button'"
          v-bind="s.to ? { to: s.to } : { type: 'button' }"
          :aria-current="active === s.id ? 'page' : undefined"
          :class="[
            'flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors md:h-9',
            active === s.id
              ? 'bg-accent text-accent-foreground'
              : ['border text-muted-foreground hover:bg-muted hover:text-foreground', !top && 'md:border-transparent'],
          ]"
          @click="!s.to && $emit('select', s.id)"
        >
          <component :is="s.icon" v-if="s.icon" class="size-4 shrink-0" aria-hidden="true" />
          {{ s.label }}
        </component>
      </li>
    </ul>
  </nav>
</template>
