<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

/** Pick one (radio) or many (checkbox) from a short list, then confirm. Used by bulk actions. */
const props = defineProps<{
  title: string
  description?: string
  options: { value: number; label: string; hint?: string }[]
  multiple?: boolean
  confirmText: string
  emptyText?: string
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ confirm: [number[]] }>()
const { t } = useI18n()
const picked = ref<number[]>([])
watch(open, (v) => v && (picked.value = []))

function toggle(v: number, on: boolean) {
  picked.value = props.multiple ? (on ? [...picked.value, v] : picked.value.filter((x) => x !== v)) : [v]
}
function done() {
  emit('confirm', picked.value)
  open.value = false
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="title" :description="description">
    <p v-if="!options.length" class="py-4 text-sm text-muted-foreground">{{ emptyText ?? t('content.search.empty') }}</p>
    <fieldset v-else class="max-h-80 space-y-1 overflow-y-auto py-1">
      <legend class="sr-only">{{ title }}</legend>
      <label
        v-for="o in options"
        :key="o.value"
        class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
      >
        <Checkbox v-if="multiple" :model-value="picked.includes(o.value)" @update:model-value="(v) => toggle(o.value, v === true)" />
        <input
          v-else
          type="radio"
          name="pick"
          class="size-4 accent-primary"
          :checked="picked[0] === o.value"
          @change="toggle(o.value, true)"
        />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm">{{ o.label }}</span>
          <span v-if="o.hint" class="block truncate text-xs text-muted-foreground">{{ o.hint }}</span>
        </span>
      </label>
    </fieldset>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button size="lg" :disabled="!picked.length" @click="done">{{ confirmText }}</Button>
    </template>
  </ResponsiveDialog>
</template>
