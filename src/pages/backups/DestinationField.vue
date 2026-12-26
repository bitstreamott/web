<script setup lang="ts">
import { useId } from 'vue'
import { inputCls } from '@/pages/modules/words'

/** Label, input, hint and error of the destination form. */
defineProps<{ label: string; hint?: string; error?: string; type?: 'text' | 'password' | 'number'; placeholder?: string; plain?: boolean; area?: boolean }>()
const model = defineModel<string | number>({ required: true })
const id = useId()
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium">{{ label }}</label>
    <textarea
      v-if="area"
      :id="id"
      v-model="model as string"
      rows="4"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      :placeholder="placeholder"
      :aria-invalid="Boolean(error) || undefined"
      :aria-describedby="`${id}-help`"
      :class="[inputCls, 'h-auto! py-2 font-mono break-all']"
    />
    <input
      v-else
      :id="id"
      v-model="model"
      :type="type ?? 'text'"
      :inputmode="type === 'number' ? 'numeric' : undefined"
      :autocomplete="type === 'password' ? 'new-password' : 'off'"
      :autocapitalize="plain ? 'off' : undefined"
      :spellcheck="plain ? false : undefined"
      :placeholder="placeholder"
      :aria-invalid="Boolean(error) || undefined"
      :aria-describedby="`${id}-help`"
      :class="inputCls"
    />
    <p :id="`${id}-help`" :class="error ? 'text-[13px] font-medium text-destructive' : 'text-[13px] text-muted-foreground'" aria-live="polite">{{ error || hint }}</p>
  </div>
</template>
