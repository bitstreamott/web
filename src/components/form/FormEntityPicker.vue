<script setup lang="ts">
import EntityPicker, { type PickerCreate, type PickerOption } from '@/components/common/EntityPicker.vue'
import FormField from './FormField.vue'

/** EntityPicker bound to a vee-validate field. Drop-in for FormSelect when the list can grow inline. */
defineProps<{ name: string; label: string; description?: string; options: PickerOption[]; create?: PickerCreate; loading?: boolean }>()
</script>

<template>
  <FormField v-slot="{ id, value, invalid, describedBy, onChange }" :name="name" :label="label" :description="description">
    <EntityPicker
      :id="id"
      :model-value="(value as string | undefined) ?? ''"
      :options="options"
      :create="create"
      :loading="loading"
      :invalid="invalid"
      :described-by="describedBy"
      @update:model-value="onChange"
    >
      <template v-if="$slots['create-fields']" #create-fields><slot name="create-fields" /></template>
    </EntityPicker>
  </FormField>
</template>
