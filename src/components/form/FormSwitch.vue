<script setup lang="ts">
import { Switch } from '@/components/ui/switch'
import FormField from './FormField.vue'

defineProps<{ name: string; label: string; description?: string }>()
</script>

<template>
  <FormField v-slot="{ id, value, describedBy, onChange }" :name="name" :label="label" :description="description" horizontal>
    <Switch :id="id" class="mt-0.5" :model-value="Boolean(value)" :aria-describedby="describedBy" @update:model-value="onChange" />
  </FormField>
</template>
