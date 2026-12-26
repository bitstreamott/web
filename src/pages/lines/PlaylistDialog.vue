<script setup lang="ts">
import { Check, Copy, Download } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { linesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { copyText } from '@/lib/ops'

/**
 * Playlist download for one line: a custom link
 * (format, output, content, full or short /playlist/U/P/T form), quick links
 * (M3U Plus, M3U standard, EPG) and the Xtream login.
 * Default link: M3U Plus, auto output (no `output` param), all content.
 * DASH is off in the panel for now. RTMP and device formats (Enigma2...) are not served.
 */
const props = defineProps<{ line: Line | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const auth = useAuthStore()

const links = useQuery({
  queryKey: computed(() => ['lines', props.line?.id, 'links']),
  queryFn: () => linesApi.links(props.line!.id),
  enabled: computed(() => open.value && !!props.line),
  meta: { silent: true },
})

type Format = 'm3u_plus' | 'm3u'
type Output = 'auto' | 'ts' | 'hls'
const format = ref<Format>('m3u_plus')
const output = ref<Output>('auto')
const keys = ref<string[]>([])
const short = ref(false)
// Every opening starts from the default link.
watch(open, (o) => {
  if (o) [format.value, output.value, keys.value, short.value] = ['m3u_plus', 'auto', [], false]
})

function build(f: Format, out: Output = 'auto', k: string[] = [], shortForm = false) {
  const l = links.data.value
  if (!l) return ''
  const q = new URLSearchParams()
  if (out !== 'auto') q.set('output', out)
  if (k.length) q.set('key', k.join(','))
  const qs = q.toString().replace(/%2C/g, ',')
  if (shortForm) return `${l.server_url}/playlist/${encodeURIComponent(l.username)}/${encodeURIComponent(l.password)}/${f}${qs ? `?${qs}` : ''}`
  const full = new URLSearchParams({ username: l.username, password: l.password, type: f })
  return `${l.server_url}/get.php?${full}${qs ? `&${qs}` : ''}`
}
const url = computed(() => build(format.value, output.value, keys.value, short.value))
const quick = computed(() => {
  const l = links.data.value
  if (!l) return []
  return [
    { id: 'plus', label: t('ops.access.m3uPlus'), value: build('m3u_plus') },
    { id: 'm3u', label: t('ops.playlist.m3uStandard'), value: build('m3u') },
    { id: 'epg', label: t('ops.access.epgUrl'), value: l.xmltv },
  ]
})

const xtream = computed(() => {
  const l = links.data.value
  if (!l) return null
  let host = l.server_url
  let port = ''
  try {
    const u = new URL(l.server_url)
    host = u.origin
    port = u.port || (u.protocol === 'https:' ? '443' : '80')
  } catch {
    // keep the raw server URL
  }
  return { host, port, username: l.username, password: l.password }
})

const formats = computed(() => [
  ['m3u_plus', t('ops.access.m3uPlus')],
  ['m3u', t('ops.playlist.m3uStandard')],
] as const)
const outputs = computed(() => [
  ['auto', t('ops.access.outputAuto')],
  ['ts', 'MPEG-TS'],
  ['hls', 'HLS'],
] as const)
// Same content keys as get.php `key=`. None picked: everything.
const contents = computed(() => [
  ['live', t('nav.streams')],
  ['movie', t('nav.movies')],
  ...(auth.can('channels_247') ? [['created_live', t('nav.createdChannels')] as const] : []),
  ['radio_streams', t('nav.radio')],
  ['series', t('nav.series')],
] as const)
function toggleKey(k: string) {
  keys.value = keys.value.includes(k) ? keys.value.filter((x) => x !== k) : [...keys.value, k]
}

const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
async function copyXtream() {
  const x = xtream.value
  if (!x) return
  await copyText(`${t('ops.access.server')}: ${x.host}\n${t('ops.playlist.port')}: ${x.port}\n${t('ops.access.username')}: ${x.username}\n${t('ops.access.password')}: ${x.password}`)
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = false), 2000)
}

const seg = (on: boolean) =>
  ['h-9 flex-1 rounded-md px-3 text-sm font-medium transition-colors md:h-7 md:text-[13px]', on ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground']
const chip = (on: boolean) =>
  ['h-9 rounded-md border px-3 text-sm font-medium transition-colors md:h-7 md:text-[13px]', on ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground']
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('ops.playlist.title', { name: line?.username ?? '' })" class="sm:max-w-2xl">
    <div v-if="line" class="flex flex-col gap-5 pb-2">
      <QueryError v-if="links.error.value" :error="links.error.value" @retry="links.refetch()" />
      <template v-else>
        <section class="flex flex-col gap-3" :aria-label="t('ops.playlist.custom')">
          <h3 class="text-sm font-semibold">{{ t('ops.playlist.custom') }}</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="flex flex-col gap-1.5">
              <span id="pl-format" class="text-xs font-medium text-muted-foreground">{{ t('ops.access.format') }}</span>
              <div class="flex rounded-lg bg-muted p-0.5" role="group" aria-labelledby="pl-format">
                <button v-for="[v, label] in formats" :key="v" type="button" :class="seg(format === v)" :aria-pressed="format === v" @click="format = v">{{ label }}</button>
              </div>
            </div>
            <div class="flex flex-col gap-1.5">
              <span id="pl-output" class="text-xs font-medium text-muted-foreground">{{ t('ops.access.output') }}</span>
              <div class="flex rounded-lg bg-muted p-0.5" role="group" aria-labelledby="pl-output">
                <button v-for="[v, label] in outputs" :key="v" type="button" :class="seg(output === v)" :aria-pressed="output === v" @click="output = v">{{ label }}</button>
              </div>
            </div>
          </div>
          <div class="flex flex-col gap-1.5">
            <span id="pl-content" class="text-xs font-medium text-muted-foreground">{{ t('ops.playlist.content') }}</span>
            <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="pl-content">
              <button v-for="[v, label] in contents" :key="v" type="button" :class="chip(keys.includes(v))" :aria-pressed="keys.includes(v)" @click="toggleKey(v)">{{ label }}</button>
            </div>
            <p class="text-[13px] text-muted-foreground">{{ t('ops.playlist.contentHint') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <span id="pl-form" class="text-xs font-medium text-muted-foreground">{{ t('ops.playlist.linkForm') }}</span>
            <div class="flex rounded-lg bg-muted p-0.5 sm:max-w-xs" role="group" aria-labelledby="pl-form">
              <button type="button" :class="seg(!short)" :aria-pressed="!short" @click="short = false">{{ t('ops.playlist.full') }}</button>
              <button type="button" :class="seg(short)" :aria-pressed="short" @click="short = true">{{ t('ops.playlist.short') }}</button>
            </div>
          </div>
          <p class="text-[13px] text-muted-foreground">
            {{ format === 'm3u_plus' ? t('ops.access.m3uPlusHint') : t('ops.access.m3uHint') }}
            <template v-if="output === 'auto'"> {{ t('ops.access.outputAutoHint') }}</template>
          </p>
          <div v-if="links.data.value" class="flex items-end gap-2">
            <CopyField class="min-w-0 flex-1" :label="t('ops.access.playlistUrl')" :value="url" mono />
            <Button size="icon" class="size-10 shrink-0 md:size-9" as-child>
              <a :href="url" download target="_blank" rel="noopener noreferrer" :aria-label="t('ops.playlist.download')" :title="t('ops.playlist.download')"><Download /></a>
            </Button>
          </div>
          <Skeleton v-else class="h-14 w-full" />
        </section>

        <section class="flex flex-col gap-3 border-t pt-4" :aria-label="t('ops.playlist.quick')">
          <h3 class="text-sm font-semibold">{{ t('ops.playlist.quick') }}</h3>
          <template v-if="links.data.value">
            <div v-for="q in quick" :key="q.id" class="flex items-end gap-2">
              <CopyField class="min-w-0 flex-1" :label="q.label" :value="q.value" mono />
              <Button variant="outline" size="icon" class="size-10 shrink-0 md:size-9" as-child>
                <a :href="q.value" download target="_blank" rel="noopener noreferrer" :aria-label="`${t('ops.playlist.download')}: ${q.label}`" :title="t('ops.playlist.download')"><Download /></a>
              </Button>
            </div>
          </template>
          <Skeleton v-for="i in 3" v-else :key="i" class="h-14 w-full" />
        </section>

        <section class="flex flex-col gap-3 border-t pt-4" :aria-label="t('ops.access.xtream')">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-semibold">{{ t('ops.access.xtream') }}</h3>
            <Button variant="outline" size="sm" :disabled="!xtream" @click="copyXtream">
              <Check v-if="copied" class="text-success" /><Copy v-else />
              {{ copied ? t('common.copied') : t('ops.common.copyAll') }}
            </Button>
          </div>
          <template v-if="xtream">
            <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
              <CopyField :label="t('ops.access.server')" :value="xtream.host" mono />
              <CopyField :label="t('ops.playlist.port')" :value="xtream.port" mono />
            </div>
            <div class="grid gap-3 sm:grid-cols-2">
              <CopyField :label="t('ops.access.username')" :value="xtream.username" mono />
              <CopyField :label="t('ops.access.password')" :value="xtream.password" mono secret />
            </div>
          </template>
          <Skeleton v-for="i in 2" v-else :key="i" class="h-14 w-full" />
        </section>
        <span class="sr-only" aria-live="polite">{{ copied ? t('toast.copied') : '' }}</span>
      </template>
    </div>

    <template #footer>
      <Button variant="outline" size="lg" class="h-11 md:h-9" @click="open = false">{{ t('common.close') }}</Button>
      <Button size="lg" class="h-11 md:h-9" as-child :disabled="!url">
        <a :href="url" download target="_blank" rel="noopener noreferrer"><Download /> {{ t('ops.playlist.download') }}</a>
      </Button>
    </template>
  </ResponsiveDialog>
</template>
