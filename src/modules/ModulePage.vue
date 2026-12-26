<script setup lang="ts">
import { computed, type Component } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SectionNav from '@/components/common/SectionNav.vue'
import ModuleView from './ModuleView.vue'
import { moduleSlot, modText } from './sdk'

/** A page of a module, inside the module's own menu when it called sdk.menu(). */
const props = defineProps<{ module: string; pageKey: string; component: Component }>()
const menu = computed(() => moduleSlot('menu').find((e) => e.module === props.module)?.def)
const top = computed(() => menu.value?.layout === 'top')
const title = computed(() => (menu.value ? modText(props.module, menu.value.label) : ''))
const items = computed(() =>
  moduleSlot('page')
    .filter((e) => e.module === props.module)
    .map((e) => ({ id: e.key, label: modText(props.module, e.def.label), icon: e.def.icon, to: e.path })),
)
</script>

<template>
  <ModuleView v-if="!menu" :component="component" />
  <template v-else>
    <PageHeader pinned :title="title" :description="menu.description ? modText(module, menu.description) : undefined" />
    <div :class="['grid grid-cols-1 gap-6', !top && 'md:grid-cols-[13rem_minmax(0,1fr)]']">
      <SectionNav :label="title" :active="pageKey" :items="items" :top="top" />
      <div class="min-w-0"><ModuleView :component="component" /></div>
    </div>
  </template>
</template>
