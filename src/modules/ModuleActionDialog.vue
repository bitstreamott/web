<script setup lang="ts">
import { computed } from 'vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { openAction, refreshPage } from './actions'
import ModuleView from './ModuleView.vue'
import { modText } from './sdk'

/** Dialog of a plugin action that has a component. One for the whole panel. */
const open = computed({
  get: () => openAction.value !== null,
  set: (v) => {
    if (v) return
    openAction.value = null
    void refreshPage()
  },
})
</script>

<template>
  <ResponsiveDialog v-if="openAction" v-model:open="open" :title="modText(openAction.entry.module, openAction.entry.def.label)">
    <ModuleView :component="openAction.entry.def.component!" :ids="openAction.ids" @close="open = false" />
  </ResponsiveDialog>
</template>
