<script setup lang="ts">
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import FormField from './FormField.vue'

defineProps<{
  name: string
  label: string
  description?: string
  placeholder?: string
  options: { value: string; label: string }[]
  /** Options still loading: skeleton rows in the dropdown, after any fixed options. */
  loading?: boolean
}>()
</script>

<template>
  <FormField v-slot="{ id, value, invalid, describedBy, onChange }" :name="name" :label="label" :description="description">
    <Select :model-value="(value as string | undefined) ?? ''" @update:model-value="onChange">
      <SelectTrigger :id="id" class="h-11 w-full md:h-9" :aria-invalid="invalid || undefined" :aria-describedby="describedBy">
        <SelectValue :placeholder="placeholder" />
      </SelectTrigger>
      <SelectContent class="max-h-72">
        <SelectItem v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</SelectItem>
        <SkeletonList v-if="loading" dense :rows="4" />
      </SelectContent>
    </Select>
  </FormField>
</template>
