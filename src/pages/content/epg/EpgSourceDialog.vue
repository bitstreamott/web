<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { epgApi } from '@/api/content'
import type { EpgSource } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { msg, zodForm } from '@/lib/zod-form'

const props = defineProps<{ source?: EpgSource | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [EpgSource] }>()
const { t } = useI18n()

const schema = z
  .object({
    name: z.string().trim().min(1, 'validation.required'),
    url: z.string().trim().regex(/^https?:\/\/\S+$/i, 'content.validation.httpUrl'),
    priority: z.string().regex(/^-?\d*$/, 'content.validation.number'),
    days_to_keep: z.string().regex(/^\d*$/, 'content.validation.number').refine((v) => !v || Number(v) <= 30, msg('content.validation.max', { max: 30 })),
  })
  .loose()
const initial = () => ({
  name: props.source?.name ?? '',
  url: props.source?.url ?? '',
  enabled: props.source?.enabled !== false,
  priority: String(props.source?.priority ?? 0),
  refresh_interval: props.source?.refresh_interval ?? 'PT12H',
  days_to_keep: String(props.source?.days_to_keep ?? 7),
})
const { handleSubmit, resetForm, isSubmitting } = useForm({ validationSchema: zodForm(schema), initialValues: initial() })
watch(open, (v) => v && resetForm({ values: initial() }))

const intervals = computed(() =>
  (['PT1H', 'PT6H', 'PT12H', 'P1D'] as const).map((v) => ({ value: v, label: t(`content.epg.every.${v}`) })),
)
const submit = handleSubmit(async (v) => {
  const body = { name: v.name.trim(), url: v.url.trim(), enabled: v.enabled !== false, priority: Number(v.priority || 0), refresh_interval: String(v.refresh_interval), days_to_keep: Number(v.days_to_keep || 7) }
  const saved = props.source ? await epgApi.sources.update(props.source.id, body) : await epgApi.sources.create(body)
  toast.success(t(props.source ? 'content.editor.saved' : 'content.epg.sourceAdded', { name: saved.name }))
  emit('saved', saved)
  open.value = false
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="source ? t('content.epg.editSource') : t('content.epg.addSource')" :description="t('content.epg.sourceHint')">
    <form id="epg-source-form" class="flex flex-col gap-4 pb-2" @submit.prevent="submit">
      <FormInput name="name" :label="t('content.fields.name')" />
      <FormInput name="url" :label="t('content.epg.xmltvUrl')" :description="t('content.epg.xmltvHint')" inputmode="url" plain :placeholder="t('content.ph.url')" />
      <div class="grid grid-cols-2 gap-4">
        <FormSelect name="refresh_interval" :label="t('content.epg.interval')" :options="intervals" />
        <FormInput name="days_to_keep" :label="t('content.epg.days')" inputmode="numeric" />
      </div>
      <FormInput name="priority" :label="t('content.epg.priority')" :description="t('content.epg.priorityHint')" inputmode="numeric" />
      <FormSwitch name="enabled" :label="t('content.fields.enabled')" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button size="lg" type="submit" form="epg-source-form" :disabled="isSubmitting">
        <LoaderCircle v-if="isSubmitting" class="animate-spin" />{{ source ? t('content.actions.save') : t('content.epg.addSource') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
