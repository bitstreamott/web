<script setup lang="ts">
import { ImageOff } from '@lucide/vue'
import { useFieldValue } from 'vee-validate'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormInput from '@/components/form/FormInput.vue'

/** Image URL input with a live preview next to it. */
const props = defineProps<{ name: string; label: string; description?: string; shape?: 'poster' | 'square' | 'wide' }>()
const { t } = useI18n()
const url = useFieldValue<string>(() => props.name)
const broken = ref(false)
watch(url, () => (broken.value = false))
</script>

<template>
  <div class="grid items-start gap-4 sm:grid-cols-[1fr_auto]">
    <FormInput :name="name" :label="label" :description="description" inputmode="url" plain :placeholder="t('content.ph.url')" />
    <div
      :class="['grid place-items-center overflow-hidden rounded-lg border bg-muted sm:mt-6', shape === 'poster' ? 'h-30 w-20' : shape === 'wide' ? 'h-14 w-24' : 'size-20']"
      role="img"
      :aria-label="url && !broken ? t('content.editor.imagePreview') : t('content.editor.noImage')"
    >
      <img v-if="url && !broken" :src="url" alt="" :class="['size-full', shape === 'square' || !shape ? 'object-contain' : 'object-cover']" @error="broken = true" />
      <ImageOff v-else class="size-5 text-muted-foreground" aria-hidden="true" />
    </div>
  </div>
</template>
