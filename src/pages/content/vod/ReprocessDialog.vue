<script setup lang="ts">
import { Check, X } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { vodJobsApi } from '@/api/content'
import type { VodJobsResult } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'

/** Explains reprocess (copy only remux to MP4) before it runs, for one item or many. */
const props = defineProps<{ kind: 'movie' | 'episode'; ids: number[] }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ started: [VodJobsResult] }>()
const { t } = useI18n()
const keep = ref(true)
watch(open, (v) => v && (keep.value = true))
const run = useMutation({
  mutationFn: () => vodJobsApi.create({ kind: props.kind, ids: props.ids, action: 'reprocess', keep_original: keep.value }),
  onSuccess: (r) => {
    emit('started', r)
    open.value = false
  },
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('content.vodJobs.reprocessTitle', { count: ids.length }, ids.length)" :description="t('content.vodJobs.reprocessLead')">
    <div class="flex flex-col gap-3 py-1 text-sm">
      <ul class="space-y-1.5">
        <li v-for="k in ['does1', 'does2', 'does3']" :key="k" class="flex gap-2"><Check class="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />{{ t(`content.vodJobs.${k}`) }}</li>
        <li v-for="k in ['not1', 'not2']" :key="k" class="flex gap-2"><X class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{{ t(`content.vodJobs.${k}`) }}</li>
      </ul>
      <label class="flex items-start gap-3 rounded-lg border p-3">
        <Switch v-model="keep" class="mt-0.5" />
        <span>
          <span class="block font-medium">{{ t('content.vodJobs.keepOriginal') }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ keep ? t('content.vodJobs.keepOn') : t('content.vodJobs.keepOff') }}</span>
        </span>
      </label>
    </div>
    <template #footer>
      <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button :disabled="run.isPending.value || !ids.length" @click="run.mutate()">{{ t('content.vodJobs.reprocessStart') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
