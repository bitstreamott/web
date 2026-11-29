<script setup lang="ts">
import { onErrorCaptured, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'

/** Renders a module component inside an error boundary: a module that throws shows a short note, not a broken page. */
defineOptions({ inheritAttrs: false })
const props = defineProps<{ component: Component }>()
const { t } = useI18n()
const failed = ref(false)
onErrorCaptured((e) => {
  console.warn('Bitstream module component failed:', e)
  failed.value = true
  return false
})
</script>

<template>
  <p v-if="failed" class="text-sm text-muted-foreground" role="status">{{ t('modules.viewFailed') }}</p>
  <component :is="props.component" v-else v-bind="$attrs" />
</template>
