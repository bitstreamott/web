<script setup lang="ts">
import { Plus, Trash2 } from '@lucide/vue'
import { useFieldArray } from 'vee-validate'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { FlagForm } from './form'

/** Extra ffmpeg flags, picked from the server allowlist (GET /system/ffmpeg). Free text flags are not possible. */
const props = defineProps<{ name: 'input_flags' | 'output_flags'; label: string; description: string; allowed: string[] }>()
const { t } = useI18n()
const { fields, push, remove, update } = useFieldArray<FlagForm>(() => props.name)
</script>

<template>
  <fieldset class="flex flex-col gap-2">
    <legend class="text-sm font-medium">{{ label }}</legend>
    <p class="-mt-1 text-[13px] text-muted-foreground">{{ description }}</p>
    <div v-for="(f, i) in fields" :key="f.key" class="flex flex-wrap items-center gap-2 sm:flex-nowrap">
      <Select :model-value="f.value.flag" @update:model-value="(v) => update(i, { ...f.value, flag: String(v) })">
        <SelectTrigger class="h-10 w-44 font-mono text-xs md:h-8" :aria-label="t('content.flags.flagN', { n: i + 1 })"><SelectValue :placeholder="t('content.flags.pick')" /></SelectTrigger>
        <SelectContent class="max-h-72">
          <SelectItem v-for="a in allowed" :key="a" :value="a" class="font-mono text-xs">{{ a }}</SelectItem>
        </SelectContent>
      </Select>
      <input
        :value="f.value.value"
        :aria-label="t('content.flags.valueN', { n: i + 1 })"
        :placeholder="t('content.flags.valuePlaceholder')"
        class="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:text-xs dark:bg-input/30"
        autocapitalize="off"
        spellcheck="false"
        @input="update(i, { ...f.value, value: ($event.target as HTMLInputElement).value })"
      />
      <Button variant="ghost" size="icon" :aria-label="t('content.flags.remove', { n: i + 1 })" @click="remove(i)"><Trash2 /></Button>
    </div>
    <div>
      <Button variant="outline" size="sm" :disabled="!allowed.length" @click="push({ flag: allowed[0] ?? '', value: '' })"><Plus /> {{ t('content.flags.add') }}</Button>
    </div>
  </fieldset>
</template>
