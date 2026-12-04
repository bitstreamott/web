<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** The port speed of the hosting plan, in Mb/s. Empty = not known. Used when the speed test cannot tell. */
const model = defineModel<number | undefined>()
const { t } = useI18n()
const id = `port-${Math.random().toString(36).slice(2, 8)}`
function onInput(e: Event) {
  const n = Number.parseInt((e.target as HTMLInputElement).value, 10)
  model.value = Number.isFinite(n) && n > 0 ? Math.min(n, 400000) : undefined
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <Label :for="id">{{ t('capacity.port.label') }}</Label>
    <Input :id="id" type="number" inputmode="numeric" min="1" max="400000" step="1" class="max-w-40" :model-value="model ?? ''" placeholder="1000" @input="onInput" />
    <p class="text-xs text-muted-foreground">{{ t('capacity.port.hint') }}</p>
  </div>
</template>
