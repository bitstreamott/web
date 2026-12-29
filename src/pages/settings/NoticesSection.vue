<script setup lang="ts">
// Notice videos: what a viewer sees instead of an error. The choice for every
// channel, and the videos made or uploaded here.
import { Clapperboard, LoaderCircle, Pencil, Play, Plus, RotateCw, Trash2, Upload } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { toastError } from '@/api/errors'
import { noticesApi, type NoticeChoice, type NoticeReason, type NoticeVideo } from '@/api/notices'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import NoticeEditor from './notices/NoticeEditor.vue'
import NoticePicker from './notices/NoticePicker.vue'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const choices = useQuery({ queryKey: ['notices'], queryFn: noticesApi.get, meta: { silent: true } })
const videos = useQuery({
  queryKey: ['notice-videos'],
  queryFn: noticesApi.videos,
  refetchInterval: (q) => (q.state.data?.some((v) => v.status === 'pending' || v.status === 'working') ? 2000 : false),
  meta: { silent: true },
})
const refresh = () => qc.invalidateQueries({ queryKey: ['notice-videos'] })

const choose = useMutation({
  mutationFn: ({ r, c }: { r: NoticeReason; c: NoticeChoice }) => noticesApi.update({ [r]: c }),
  onSuccess: (d) => {
    qc.setQueryData(['notices'], d)
    toast.success(t('ops.common.saved'))
  },
  onError: toastError,
})

const editing = ref(false)
const edited = ref<NoticeVideo>()
function edit(v?: NoticeVideo) {
  edited.value = v
  editing.value = true
}

const playing = ref<{ title: string; url: string }>()
const playOpen = ref(false)
const stop = () => {
  if (playing.value) URL.revokeObjectURL(playing.value.url)
  playing.value = undefined
}
watch(playOpen, (o) => !o && stop())
onBeforeUnmount(stop)
async function play(id: number | NoticeReason, title: string) {
  try {
    const url = URL.createObjectURL(await noticesApi.file(id))
    stop()
    playing.value = { title, url }
    playOpen.value = true
  } catch (e) {
    toastError(e)
  }
}
/** Plays what a row of the picker shows. */
const playChoice = (r: NoticeReason, v: string) => play(v === 'builtin' ? r : Number(v), t(`notices.reason.${r}.name`))

const sent = ref<number | null>(null)
async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 50 << 20) return void toast.error(t('errors.file_too_large'))
  sent.value = 0
  try {
    await noticesApi.upload(file.name.replace(/\.[^.]*$/, '').slice(0, 80) || 'MP4', file, (p) => (sent.value = p))
    toast.success(t('notices.editor.saved'))
    void refresh()
  } catch (err) {
    toastError(err)
  } finally {
    sent.value = null
  }
}

const renaming = ref<NoticeVideo>()
const renameOpen = ref(false)
const newName = ref('')
function askName(v: NoticeVideo) {
  renaming.value = v
  newName.value = v.name
  renameOpen.value = true
}
async function run(p: Promise<unknown>) {
  try {
    await p
    void refresh()
    return true
  } catch (e) {
    toastError(e)
    return false
  }
}
async function rename() {
  if (renaming.value && (await run(noticesApi.rename(renaming.value.id, newName.value.trim())))) renameOpen.value = false
}
async function remove(v: NoticeVideo) {
  if (await confirm({ title: t('notices.list.removeTitle', { name: v.name }), description: t('notices.list.removeBody'), confirmText: t('notices.list.remove'), destructive: true }))
    await run(noticesApi.remove(v.id))
}
function about(v: NoticeVideo) {
  if (v.status === 'pending' || v.status === 'working') return t(`notices.list.${v.status}`)
  if (v.status === 'failed') return t(`notices.list.failed.${['too_long', 'invalid_video', 'node_lost'].includes(v.error) ? v.error : 'encode_failed'}`)
  return t('notices.list.ready', { s: Math.round(v.duration_ms / 1000), size: fmt.bytes(v.bytes) })
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.settings.sections.notices') }}</CardTitle>
      <CardDescription>{{ t('ops.settings.about.notices') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <QueryError v-if="choices.error.value" :error="choices.error.value" @retry="choices.refetch()" />
      <SkeletonForm v-else-if="!choices.data.value" :fields="4" />
      <NoticePicker v-else :model-value="choices.data.value" mode="panel" :disabled="choose.isPending.value" @change="(r, c) => choose.mutate({ r, c })">
        <template #after="{ reason, value }">
          <Button variant="outline" size="icon" class="size-11 shrink-0 md:size-9" :disabled="value === 'off'" :aria-label="t('notices.list.playOf', { name: t(`notices.reason.${reason}.name`) })" @click="playChoice(reason, value)"><Play /></Button>
        </template>
      </NoticePicker>
      <p class="mt-4 text-[13px] text-muted-foreground">{{ t('notices.rules') }}</p>
    </CardContent>
  </Card>

  <Card>
    <CardHeader>
      <CardTitle>{{ t('notices.list.title') }}</CardTitle>
      <CardDescription>{{ t('notices.list.hint') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <div v-if="videos.data.value?.length" class="flex flex-wrap gap-2">
        <Button as="label" variant="outline" class="cursor-pointer" :class="sent !== null && 'pointer-events-none opacity-50'"><Upload aria-hidden="true" /> {{ t('notices.list.upload') }}<input type="file" class="sr-only" accept="video/mp4,.mp4" :disabled="sent !== null" @change="onFile" /></Button>
        <Button @click="edit()"><Plus /> {{ t('notices.list.create') }}</Button>
      </div>
      <div v-if="sent !== null" class="flex flex-col gap-1.5" role="status">
        <p class="text-sm">{{ t('notices.list.sending', { p: sent }) }}</p>
        <Progress :model-value="sent" :aria-label="t('notices.list.upload')" />
      </div>
      <QueryError v-if="videos.error.value" :error="videos.error.value" @retry="videos.refetch()" />
      <SkeletonForm v-else-if="!videos.data.value" :fields="2" />
      <EmptyState v-else-if="!videos.data.value.length" :icon="Clapperboard" :title="t('notices.list.empty')" :description="t('notices.list.emptyHint')">
        <Button @click="edit()"><Plus /> {{ t('notices.list.create') }}</Button>
        <Button as="label" variant="outline" class="cursor-pointer" :class="sent !== null && 'pointer-events-none opacity-50'"><Upload aria-hidden="true" /> {{ t('notices.list.upload') }}<input type="file" class="sr-only" accept="video/mp4,.mp4" :disabled="sent !== null" @change="onFile" /></Button>
      </EmptyState>
      <ul v-else class="flex flex-col divide-y rounded-lg border">
        <li v-for="v in videos.data.value" :key="v.id" class="flex items-center gap-2 p-3">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ v.name }}</p>
            <p class="flex items-center gap-1.5 text-[13px]" :class="v.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'">
              <LoaderCircle v-if="v.status === 'pending' || v.status === 'working'" class="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ about(v) }}
            </p>
          </div>
          <div class="flex shrink-0">
            <Button v-if="v.status === 'failed'" variant="ghost" size="icon" class="size-11 md:size-9" :aria-label="t('notices.list.retryOf', { name: v.name })" @click="run(noticesApi.retry(v.id))"><RotateCw /></Button>
            <Button variant="ghost" size="icon" class="size-11 md:size-9" :disabled="!v.playable" :aria-label="t('notices.list.playOf', { name: v.name })" @click="play(v.id, v.name)"><Play /></Button>
            <Button variant="ghost" size="icon" class="size-11 md:size-9" :aria-label="t('notices.list.editOf', { name: v.name })" @click="v.kind === 'design' ? edit(v) : askName(v)"><Pencil /></Button>
            <Button variant="ghost" size="icon" class="size-11 md:size-9" :aria-label="t('notices.list.removeOf', { name: v.name })" @click="remove(v)"><Trash2 /></Button>
          </div>
        </li>
      </ul>
    </CardContent>
  </Card>

  <NoticeEditor v-model:open="editing" :video="edited" />
  <ResponsiveDialog v-model:open="playOpen" :title="playing?.title ?? ''" class="sm:max-w-3xl">
    <video v-if="playing" :src="playing.url" autoplay loop muted controls playsinline class="mb-2 aspect-video w-full rounded-lg bg-black" />
  </ResponsiveDialog>
  <ResponsiveDialog v-model:open="renameOpen" :title="t('notices.editor.name')">
    <form id="notice-rename" class="pb-2" @submit.prevent="rename"><Input v-model="newName" maxlength="80" required :aria-label="t('notices.editor.name')" /></form>
    <template #footer>
      <Button type="submit" form="notice-rename" size="lg" :disabled="!newName.trim()">{{ t('ops.common.saveChanges') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
