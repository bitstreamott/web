<script setup lang="ts">
import { Clapperboard, Compass, Film, Languages, LoaderCircle, LogOut, Moon, Store, Sun, Tv, Users } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { refDebounced, useEventListener } from '@vueuse/core'
import { ListboxItem } from 'reka-ui'
import { computed, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { SearchHit } from '@/api/types'
import StatusBadge from '@/components/common/StatusBadge.vue'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { useTheme } from '@/composables/useTheme'
import { startTour } from '@/composables/useTour'
import { navFor, navLabelKey } from '@/config/navigation'
import { LOCALES, setLocale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

/**
 * Ctrl/Cmd+K. Jumps to any page and runs app actions, and finds lines, resellers, streams,
 * movies and series through GET /search (debounced 200 ms, 5 per group, server applies roles).
 * Remote hits are plain ListboxItems, not CommandItems: the server already filtered them, and the
 * local filter keeps scores by item id (ids repeat on remount), so it would hide fresh results.
 */
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const mode = useTheme()

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    open.value = !open.value
  }
})

const groups = computed(() => navFor(auth.role, auth.can))

function run(fn: () => unknown) {
  open.value = false
  void fn()
}

// Remote search. term follows the input; the query waits 200 ms after the last key.
const term = ref('')
watch(open, (v) => {
  if (!v) term.value = ''
})
const debounced = refDebounced(computed(() => term.value.trim()), 200)
const remote = useQuery({
  queryKey: computed(() => ['search', debounced.value]),
  queryFn: ({ signal }) => dashboardApi.search(debounced.value, signal),
  enabled: computed(() => open.value && debounced.value.length >= 2),
  staleTime: 30_000,
  retry: false,
  meta: { silent: true },
})

type RemoteGroup = { key: string; icon: Component; heading: string; hits: SearchHit[]; to: (h: SearchHit) => string }
const streamPath: Record<string, string> = { live: '/streams', radio: '/radio', created: '/created-channels' }
const remoteGroups = computed<RemoteGroup[]>(() => {
  const r = term.value.trim().length >= 2 ? remote.data.value : undefined
  if (!r) return []
  const reseller = auth.role === 'reseller'
  const all: RemoteGroup[] = [
    { key: 'lines', icon: Users, heading: t(navLabelKey('lines', auth.role)), hits: r.lines, to: (h) => `/lines/${h.id}` },
    { key: 'users', icon: Store, heading: t(reseller ? 'navReseller.subResellers' : 'nav.resellers'), hits: r.users, to: (h) => `/users/${h.id}` },
    { key: 'streams', icon: Tv, heading: t('nav.streams'), hits: r.streams, to: (h) => `${streamPath[h.kind ?? 'live'] ?? '/streams'}/${h.id}` },
    { key: 'movies', icon: Film, heading: t('nav.movies'), hits: r.movies, to: (h) => `/movies/${h.id}` },
    { key: 'series', icon: Clapperboard, heading: t('nav.series'), hits: r.series, to: (h) => `/series/${h.id}` },
  ]
  return all.filter((g) => g.hits.length)
})
const searching = computed(() => term.value.trim().length >= 2 && (remote.isFetching.value || term.value.trim() !== debounced.value))

/** Splits text around the first case-insensitive match of the term, for <mark>. */
function parts(text: string): [string, string, string] {
  const q = term.value.trim()
  const i = q ? text.toLocaleLowerCase().indexOf(q.toLocaleLowerCase()) : -1
  return i < 0 ? [text, '', ''] : [text.slice(0, i), text.slice(i, i + q.length), text.slice(i + q.length)]
}
/** Lines show every state; other hits only when disabled. */
type HitStatus = 'active' | 'expired' | 'disabled' | 'blocked'
function hitStatus(g: string, h: SearchHit): HitStatus | null {
  if (!h.status) return null
  if (g === 'lines') return h.status === 'banned' ? 'blocked' : (h.status as HitStatus)
  return h.status === 'disabled' ? 'disabled' : null
}
</script>

<template>
  <CommandDialog v-model:open="open" :title="t('command.title')" :description="t('command.description')">
    <CommandInput :placeholder="t('command.placeholder')" @input="(e: Event) => (term = (e.target as HTMLInputElement).value)" />
    <CommandList class="max-h-[min(60vh,420px)]">
      <CommandEmpty v-if="!remoteGroups.length && !searching">{{ t('command.empty') }}</CommandEmpty>
      <div v-for="g in remoteGroups" :key="g.key" role="group" :aria-label="g.heading" class="p-1">
        <div class="px-2 py-1.5 text-xs font-medium text-muted-foreground" aria-hidden="true">{{ g.heading }}</div>
        <ListboxItem
          v-for="h in g.hits"
          :key="`${g.key}:${h.id}`"
          :value="`${g.key}:${h.id}`"
          data-slot="command-item"
          class="relative flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-muted data-highlighted:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4"
          @select="run(() => router.push(g.to(h)))"
        >
          <component :is="g.icon" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">
            <template v-for="(p, i) in parts(h.title)" :key="i"><mark v-if="i === 1" class="rounded-sm bg-primary/15 text-foreground">{{ p }}</mark><template v-else>{{ p }}</template></template>
            <span v-if="h.subtitle" class="ml-1.5 text-xs text-muted-foreground">
              <template v-for="(p, i) in parts(h.subtitle)" :key="i"><mark v-if="i === 1" class="rounded-sm bg-primary/15 text-foreground">{{ p }}</mark><template v-else>{{ p }}</template></template>
            </span>
          </span>
          <StatusBadge v-if="hitStatus(g.key, h)" :status="hitStatus(g.key, h)!" size="sm" />
        </ListboxItem>
      </div>
      <p v-if="searching" class="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground" role="status">
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" /> {{ t('command.searching') }}
      </p>
      <p v-else-if="term.trim().length === 1" class="px-3 py-2 text-xs text-muted-foreground">{{ t('command.minChars') }}</p>
      <CommandGroup v-for="g in groups" :key="g.id" :heading="t(`navGroup.${g.id}`)">
        <CommandItem
          v-for="item in g.items"
          :key="item.path"
          :value="`${t(navLabelKey(item.name, auth.role))} ${item.path}`"
          @select="run(() => router.push(item.path))"
        >
          <component :is="item.icon" aria-hidden="true" />
          {{ t(navLabelKey(item.name, auth.role)) }}
        </CommandItem>
      </CommandGroup>
      <CommandSeparator />
      <CommandGroup :heading="t('command.actions')">
        <CommandItem :value="t('shell.themeLight')" @select="run(() => (mode = 'light'))"><Sun /> {{ t('command.useTheme', { theme: t('shell.themeLight') }) }}</CommandItem>
        <CommandItem :value="t('shell.themeDark')" @select="run(() => (mode = 'dark'))"><Moon /> {{ t('command.useTheme', { theme: t('shell.themeDark') }) }}</CommandItem>
        <CommandItem v-for="l in LOCALES" :key="l.code" :value="`language ${l.label}`" @select="run(() => setLocale(l.code))">
          <Languages /> <span :lang="l.code">{{ l.label }}</span>
        </CommandItem>
        <CommandItem :value="t('tour.restart')" @select="run(startTour)"><Compass /> {{ t('tour.restart') }}</CommandItem>
        <CommandItem :value="t('auth.signOut')" @select="run(auth.logout)"><LogOut /> {{ t('auth.signOut') }}</CommandItem>
      </CommandGroup>
    </CommandList>
  </CommandDialog>
</template>
