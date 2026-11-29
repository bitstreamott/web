<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { moviesApi, seriesApi, streamsApi } from '@/api/content'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { QK } from './lib'

type DuplicateKind = 'stream' | 'movie' | 'series'

/** Name and "turn on" for a copy, then opens the copy's editor. Streams pass their kind (live, radio, created). */
const props = defineProps<{ kind: DuplicateKind; item: { id: number; name: string; kind?: string } | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const qc = useQueryClient()
const router = useRouter()
const name = ref('')
const enabled = ref(false)
watch(open, (v) => {
  if (v && props.item) {
    name.value = t('content.duplicate.copyName', { name: props.item.name }).slice(0, 255)
    enabled.value = false
  }
})

const editorBase = (k: DuplicateKind, streamKind?: string) =>
  k !== 'stream' ? `/${k === 'movie' ? 'movies' : 'series'}` : streamKind === 'radio' ? '/radio' : streamKind === 'created' ? '/created-channels' : '/streams'

const run = useMutation({
  mutationFn: (): Promise<{ id: number; name: string; kind?: string }> => {
    const body = { name: name.value.trim(), enabled: enabled.value }
    const id = props.item!.id
    return props.kind === 'movie' ? moviesApi.duplicate(id, body) : props.kind === 'series' ? seriesApi.duplicate(id, body) : streamsApi.duplicate(id, body)
  },
  onSuccess: (c) => {
    void qc.invalidateQueries({ queryKey: [QK] })
    toast.success(t('content.duplicate.done', { name: c.name }))
    open.value = false
    void router.push(`${editorBase(props.kind, c.kind)}/${c.id}`)
  },
})
const hint = computed(() => t(`content.duplicate.hint.${props.kind}`))
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('content.duplicate.title', { name: item?.name ?? '' })" :description="hint">
    <form id="duplicate-form" class="space-y-4 py-1" @submit.prevent="name.trim() && run.mutate()">
      <div class="space-y-2">
        <Label for="duplicate-name">{{ t('content.duplicate.name') }}</Label>
        <Input id="duplicate-name" v-model="name" maxlength="255" required autofocus />
      </div>
      <Label class="min-h-11 cursor-pointer font-normal">
        <Checkbox :model-value="enabled" @update:model-value="(v) => (enabled = v === true)" />
        {{ t('content.duplicate.enable') }}
      </Label>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button size="lg" type="submit" form="duplicate-form" :disabled="!name.trim() || run.isPending.value">{{ t('content.actions.duplicate') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
