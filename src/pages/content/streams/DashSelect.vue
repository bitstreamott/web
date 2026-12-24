<script setup lang="ts">
import { useId } from 'vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** One labelled list of DASH tracks: name, codec and bitrate. */
export interface TrackOption {
  id: string
  label: string
  detail?: string
  disabled?: boolean
}
defineProps<{ label: string; options: TrackOption[] }>()
const value = defineModel<string>({ required: true })
const uid = useId()
</script>

<template>
  <div class="min-w-0 flex-1 basis-44 sm:max-w-72">
    <label :for="uid" class="mb-1 block text-xs text-muted-foreground">{{ label }}</label>
    <!-- The list does not take an empty value, hence the "=". -->
    <Select :model-value="`=${value}`" @update:model-value="(v) => (value = String(v).slice(1))">
      <SelectTrigger :id="uid" class="h-10 w-full text-[13px] md:h-8"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem v-for="o in options" :key="o.id" :value="`=${o.id}`" :disabled="o.disabled" class="text-[13px]">
          {{ o.label }} <span v-if="o.detail" class="tabular text-xs text-muted-foreground">({{ o.detail }})</span>
        </SelectItem>
      </SelectContent>
    </Select>
  </div>
</template>
