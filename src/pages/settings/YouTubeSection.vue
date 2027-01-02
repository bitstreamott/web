<script setup lang="ts">
import { CircleCheck, Cookie, FlaskConical, LoaderCircle, RefreshCw, Trash2, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { isYouTube, youtubeApi, type YouTube, type YouTubeServer, type YouTubeUpdate } from '@/api/youtube'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'

/** YouTube lives as channel sources: yt-dlp on the servers, quality, proxy and cookies. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const KEY = ['youtube']
const q = useQuery({
  queryKey: KEY,
  queryFn: youtubeApi.get,
  refetchInterval: (x) => (x.state.data?.servers.some((s) => s.state === 'installing') ? 3000 : 15_000),
  meta: { silent: true },
})
const cfg = computed(() => q.data.value)
const servers = computed(() => q.data.value?.servers ?? [])

const form = useForm({
  initialValues: { enabled: true, auto_update: true, max_height: '1080', proxy: '' },
  validationSchema: zodForm(
    z.object({
      enabled: z.boolean(),
      auto_update: z.boolean(),
      max_height: z.string(),
      proxy: z.string().trim().refine((v) => !v || /^(https?|socks5h?):\/\/[^/\s]+\/?$/i.test(v), 'youtube.proxyInvalid'),
    }),
  ),
})
const fill = (s: YouTube) => form.resetForm({ values: { enabled: s.enabled, auto_update: s.auto_update, max_height: String(s.max_height), proxy: '' } })
useServerForm(() => q.data.value, () => form.meta.value.dirty, fill)
const save = useMutation({
  mutationFn: (body: YouTubeUpdate) => youtubeApi.update(body),
  onSuccess: (s) => {
    qc.setQueryData(KEY, s)
    fill(s)
    toast.success(t('ops.common.saved'))
  },
})
const submit = form.handleSubmit((v) =>
  save.mutate({ enabled: v.enabled, auto_update: v.auto_update, max_height: Number(v.max_height), ...(v.proxy ? { proxy: v.proxy } : {}) }),
)
const heights = computed(() => [1080, 720, 480, 360, 1440, 2160, 0].map((h) => ({ value: String(h), label: h ? `${h}p` : t('youtube.noLimit') })))

const update = useMutation({
  mutationFn: (ids: number[]) => youtubeApi.updateServers(ids),
  onSuccess: (r) => toast.success(t('youtube.updateAsked', { n: r.node_ids.length }, r.node_ids.length)),
  onSettled: () => void q.refetch(),
})
const canUpdate = (s: YouTubeServer) => s.online && s.state !== 'too_old' && s.state !== 'missing' && s.state !== 'installing'

// Cookies: 0 is the common ones, else a server.
const cookiesOf = ref<number | null>(null)
const cookies = ref('')
const cookiesError = ref('')
const cookiesServer = computed(() => servers.value.find((s) => s.id === cookiesOf.value))
function openCookies(id: number) {
  cookies.value = cookiesError.value = ''
  cookiesOf.value = id
}
const sendCookies = useMutation({
  mutationFn: async () => {
    if (cookiesOf.value) await youtubeApi.setCookies(cookiesOf.value, cookies.value)
    else await youtubeApi.update({ cookies: cookies.value })
  },
  onSuccess: () => {
    cookiesOf.value = null
    cookies.value = ''
    toast.success(t('ops.common.saved'))
    void q.refetch()
  },
  onError: (e) => (cookiesError.value = e instanceof ApiError && e.code === 'validation_failed' ? t('youtube.cookiesInvalid') : errorMessage(e)),
  meta: { silent: true },
})
const sending = computed(() => sendCookies.isPending.value)
const submitCookies = () => sendCookies.mutate()
async function pickFile(e: Event) {
  const el = e.target as HTMLInputElement
  const f = el.files?.[0]
  if (f) cookies.value = await f.text()
  el.value = ''
}
const dropCookies = useMutation({
  mutationFn: async (id: number) => {
    if (id) await youtubeApi.removeCookies(id)
    else await youtubeApi.update({ cookies: null })
  },
  onSettled: () => void q.refetch(),
})
async function removeCookies(id: number) {
  if (await confirm({ title: t('youtube.cookiesRemove'), description: id ? t('youtube.cookiesRemoveOwn') : t('youtube.cookiesRemoveAll'), confirmText: t('youtube.remove'), destructive: true }))
    dropCookies.mutate(id)
}

const url = ref('')
const testOn = ref('')
const ready = computed(() => servers.value.filter((s) => s.online && s.state === 'ready'))
watch(ready, (l) => {
  if (!l.some((s) => String(s.id) === testOn.value)) testOn.value = l[0] ? String(l[0].id) : ''
}, { immediate: true })
const test = useMutation({ mutationFn: () => youtubeApi.test(url.value.trim(), Number(testOn.value)) })
const testing = computed(() => test.isPending.value)
const result = computed(() => (testing.value ? undefined : test.data.value))
const okText = computed(() => {
  const r = result.value
  return r?.ok ? t('youtube.testOk', { title: r.title, height: r.height, s: fmt.number(r.ms / 1000, { maximumFractionDigits: 1 }) }) : ''
})
const tone = (s: YouTubeServer) => (s.state === 'ready' ? 'text-success' : s.state === 'error' ? 'text-destructive' : 'text-muted-foreground')
</script>

<template>
  <QueryError v-if="q.error.value && !cfg" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonForm v-else-if="!cfg" :fields="4" />
  <template v-else>
    <Card>
      <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
        <CardHeader>
          <CardTitle>{{ t('youtube.title') }}</CardTitle>
          <CardDescription>{{ t('youtube.subtitle') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-5 sm:grid-cols-2">
          <FormSwitch class="sm:col-span-2" name="enabled" :label="t('youtube.enabled')" :description="t('youtube.enabledHint')" />
          <FormSwitch class="sm:col-span-2" name="auto_update" :label="t('youtube.autoUpdate')" :description="t('youtube.autoUpdateHint')" />
          <FormSelect name="max_height" :label="t('youtube.maxHeight')" :description="t('youtube.maxHeightHint')" :options="heights" />
          <div>
            <FormInput name="proxy" autocomplete="off" :label="t('youtube.proxy')" :description="cfg?.proxy_host ? t('youtube.proxySet', { host: cfg?.proxy_host ?? '' }) : t('youtube.proxyHint')" placeholder="socks5://user:pass@10.0.0.1:1080" plain />
            <Button v-if="cfg?.proxy_host" type="button" variant="ghost" size="sm" class="mt-1" :disabled="save.isPending.value" @click="save.mutate({ proxy: '' })"><Trash2 /> {{ t('youtube.proxyRemove') }}</Button>
          </div>
        </CardContent>
        <CardFooter class="mt-1 justify-end">
          <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
        </CardFooter>
      </form>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('youtube.cookies') }}</CardTitle>
        <CardDescription>{{ t('youtube.cookiesHint') }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="min-w-0 flex-1">{{ cfg?.cookies ? t('youtube.cookiesSet', { when: cfg?.cookies_at ? fmt.relative(cfg?.cookies_at) : '' }) : t('youtube.cookiesNone') }}</span>
          <Button variant="outline" size="sm" class="h-10 md:h-8" @click="openCookies(0)"><Cookie /> {{ cfg?.cookies ? t('youtube.cookiesChange') : t('youtube.cookiesAdd') }}</Button>
          <Button v-if="cfg?.cookies" variant="ghost" size="sm" class="h-10 md:h-8" :disabled="dropCookies.isPending.value" @click="removeCookies(0)"><Trash2 /> {{ t('youtube.remove') }}</Button>
        </div>
        <p class="flex gap-2 rounded-lg border bg-muted/40 p-3 text-[13px] text-muted-foreground"><TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('youtube.cookiesWarn') }}</p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <div class="flex flex-wrap items-start gap-3">
          <div class="min-w-0 flex-1 space-y-1.5">
            <CardTitle>{{ t('youtube.servers') }}</CardTitle>
            <CardDescription>{{ t('youtube.serversHint') }}</CardDescription>
          </div>
          <Button variant="outline" size="sm" class="h-10 md:h-8" :disabled="update.isPending.value || !servers.some(canUpdate)" @click="update.mutate([])"><RefreshCw /> {{ t('youtube.updateAll') }}</Button>
        </div>
      </CardHeader>
      <CardContent class="space-y-4">
        <ul class="divide-y rounded-lg border">
          <li v-for="s in servers" :key="s.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
            <span class="min-w-40 flex-1">
              <span class="font-medium">{{ s.name }}</span>
              <span v-if="s.yt_dlp" class="block text-xs text-muted-foreground">yt-dlp {{ s.yt_dlp }} · Deno {{ s.deno }}<template v-if="s.checked_at"> · {{ t('youtube.checked', { when: fmt.relative(s.checked_at) }) }}</template></span>
              <span v-if="s.error" class="block text-xs break-words text-destructive" role="alert">{{ s.error }}</span>
            </span>
            <span :class="['flex items-center gap-1.5', tone(s)]" role="status">
              <LoaderCircle v-if="s.state === 'installing'" class="size-4 animate-spin" aria-hidden="true" />
              <CircleCheck v-else-if="s.state === 'ready'" class="size-4" aria-hidden="true" />
              {{ s.online ? t(`youtube.state.${s.state}`) : t('youtube.offline') }}
            </span>
            <span class="flex items-center gap-1">
              <Button variant="ghost" size="sm" class="h-10 md:h-8" :aria-label="t('youtube.cookiesOf', { name: s.name })" @click="openCookies(s.id)"><Cookie /> {{ s.cookies ? t('youtube.cookiesOwn') : t('youtube.cookiesCommon') }}</Button>
              <Button v-if="s.cookies" variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('youtube.cookiesRemoveOf', { name: s.name })" @click="removeCookies(s.id)"><Trash2 /></Button>
              <Button variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('youtube.updateOne', { name: s.name })" :title="t('youtube.update')" :disabled="update.isPending.value || !canUpdate(s)" @click="update.mutate([s.id])"><RefreshCw /></Button>
            </span>
          </li>
        </ul>

        <form class="space-y-2" @submit.prevent="test.mutate()">
          <label for="yt-url" class="text-sm font-medium">{{ t('youtube.test') }}</label>
          <div class="flex flex-wrap gap-2">
            <Input id="yt-url" v-model="url" type="url" autocomplete="off" class="h-10 min-w-52 flex-1 md:h-9" placeholder="https://www.youtube.com/@canal/live" />
            <Select v-model="testOn">
              <SelectTrigger class="h-10 w-44 md:h-9" :aria-label="t('youtube.testOn')"><SelectValue :placeholder="t('youtube.testOn')" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="s in ready" :key="s.id" :value="String(s.id)">{{ s.name }}</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" variant="outline" class="h-10 md:h-9" :disabled="testing || !isYouTube(url) || !testOn">
              <LoaderCircle v-if="testing" class="animate-spin" /><FlaskConical v-else /> {{ t('youtube.testRun') }}
            </Button>
          </div>
          <div v-if="result" class="text-sm" role="status">
            <p v-if="result.ok" class="text-success">{{ okText }}</p>
            <template v-else>
              <p class="text-destructive">{{ t(`content.probe.errors.${result.error_code || 'probe_failed'}`) }}</p>
              <p class="text-xs break-words text-muted-foreground">{{ result.error }}</p>
            </template>
          </div>
        </form>
      </CardContent>
    </Card>

    <Dialog :open="cookiesOf !== null" @update:open="(o) => { if (!o) cookiesOf = null }">
      <DialogContent class="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{{ cookiesServer ? t('youtube.cookiesOf', { name: cookiesServer.name }) : t('youtube.cookies') }}</DialogTitle>
          <DialogDescription>{{ t('youtube.cookiesHow') }}</DialogDescription>
        </DialogHeader>
        <ol class="list-decimal space-y-1 pl-5 text-sm">
          <li v-for="n in 4" :key="n">{{ t(`youtube.how${n}`) }}</li>
        </ol>
        <label class="flex flex-col gap-1.5 text-sm">
          <span class="font-medium">{{ t('youtube.cookiesText') }}</span>
          <Textarea v-model="cookies" rows="7" :spellcheck="false" autocomplete="off" class="max-h-60 font-mono text-xs" placeholder="# Netscape HTTP Cookie File" />
        </label>
        <label class="flex flex-col gap-1.5 text-sm">
          <span class="font-medium">{{ t('youtube.cookiesFile') }}</span>
          <input type="file" accept=".txt,text/plain" class="text-sm" @change="pickFile" />
        </label>
        <p v-if="cookiesError" class="text-sm text-destructive" role="alert">{{ cookiesError }}</p>
        <DialogFooter>
          <Button variant="outline" @click="cookiesOf = null">{{ t('common.cancel') }}</Button>
          <Button :disabled="!cookies.trim() || sending" @click="submitCookies">{{ t('youtube.cookiesSave') }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </template>
</template>
