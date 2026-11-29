<script setup lang="ts">
import FormField from './FormField.vue'

defineProps<{ name: string; label: string; description?: string; placeholder?: string; rows?: number }>()
</script>

<template>
  <FormField v-slot="{ id, value, invalid, describedBy, onChange, onBlur }" :name="name" :label="label" :description="description">
    <textarea
      :id="id"
      :value="(value as string | undefined) ?? ''"
      :rows="rows ?? 4"
      :placeholder="placeholder"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedBy"
      class="w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
      @input="onChange(($event.target as HTMLTextAreaElement).value)"
      @blur="onBlur"
    />
  </FormField>
</template>
