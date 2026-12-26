<script setup lang="ts">
import { ChevronDown, CircleCheck, CircleX, ExternalLink, Info, ShieldCheck, TriangleAlert } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { HealthCheck } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { docsLink } from '@/config/docs'
import UpdateNotice from './UpdateNotice.vue'

/** "Service status": best practice checks computed by the control (GET /dashboard/health, cached 60 s). */
const props = defineProps<{ now: number }>()
const { t, locale } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: ['dashboard', 'health'],
  queryFn: dashboardApi.health,
  refetchInterval: 60_000,
  meta: { silent: true },
})
const h = computed(() => q.data.value)
const showAll = ref(false)

const GROUPS = ['security', 'data', 'infra'] as const
const rank = { critical: 0, warning: 1, info: 2 } as const
// Failing first, the most serious on top.
const order = (c: HealthCheck) => (c.pass ? 3 : rank[c.severity])
const passed = computed(() => (h.value?.checks ?? []).filter((c) => c.pass).length)
const groups = computed(() =>
  GROUPS.map((g) => ({
    g,
    checks: (h.value?.checks ?? [])
      .filter((c) => c.group === g && (showAll.value || !c.pass))
      .sort((a, b) => order(a) - order(b)),
  })).filter((x) => x.checks.length),
)

const STATE = {
  ok: { icon: ShieldCheck, cls: 'text-success', ring: 'bg-success/12' },
  attention: { icon: TriangleAlert, cls: 'text-warning-foreground dark:text-warning', ring: 'bg-warning/15' },
  problem: { icon: CircleX, cls: 'text-destructive', ring: 'bg-destructive/10' },
} as const
const ICON = {
  pass: { icon: CircleCheck, cls: 'text-success' },
  critical: { icon: CircleX, cls: 'text-destructive' },
  warning: { icon: TriangleAlert, cls: 'text-warning-foreground dark:text-warning' },
  info: { icon: Info, cls: 'text-info' },
} as const
const icon = (c: HealthCheck) => (c.pass ? ICON.pass : ICON[c.severity])

function reason(c: HealthCheck) {
  const n = Number(c.params?.count ?? 0)
  return t(`health.reason.${c.reason}`, { ...c.params, count: n }, n)
}
/** Panel path or docs page ("docs:/guides/backups"); docs links need the docs site configured. */
function fix(c: HealthCheck): { to?: string; href?: string } | null {
  const l = c.fix_link
  if (!l) return null
  if (l.startsWith('docs:')) {
    const href = docsLink(l.slice(5), locale.value)
    return href ? { href } : null
  }
  return { to: l }
}
</script>

<template>
  <Card class="col-span-12 gap-0 overflow-hidden py-0" :aria-label="t('health.title')" data-testid="service-status">
    <QueryError v-if="q.isError.value && !h" compact class="m-4" :error="q.error.value" @retry="q.refetch()" />
    <div v-else-if="!h" class="flex items-center gap-3 p-4">
      <Skeleton class="size-10 rounded-full" />
      <div class="flex-1 space-y-2"><Skeleton class="h-4 w-40" /><Skeleton class="h-3 w-56" /></div>
    </div>
    <template v-else>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
        <span
          :class="['flex size-10 shrink-0 items-center justify-center rounded-full', STATE[h.state].ring]"
          aria-hidden="true"
        >
          <component :is="STATE[h.state].icon" :class="['size-5', STATE[h.state].cls]" />
        </span>
        <div class="min-w-0 flex-1 basis-52">
          <h2 class="text-[13px] font-medium text-muted-foreground">{{ t('health.title') }}</h2>
          <p class="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
            <span :class="STATE[h.state].cls">{{ t(`health.state.${h.state}`) }}</span>
            <span class="text-sm font-normal text-muted-foreground tabular">{{
              t('health.summary', { passed, total: h.checks.length })
            }}</span>
          </p>
        </div>
        <span class="hidden text-xs text-muted-foreground sm:inline">{{
          t('health.checkedAt', { time: fmt.relative(h.generated_at, props.now) })
        }}</span>
        <button
          type="button"
          class="inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground md:min-h-8"
          :aria-expanded="showAll"
          @click="showAll = !showAll"
        >
          {{ showAll ? t('health.showLess') : t('health.showAll') }}
          <ChevronDown
            :class="['size-4 transition-transform motion-reduce:transition-none', showAll && 'rotate-180']"
            aria-hidden="true"
          />
        </button>
      </div>
      <UpdateNotice />
      <div v-if="groups.length" class="grid border-t md:grid-cols-3 md:divide-x">
        <section
          v-for="grp in groups"
          :key="grp.g"
          :aria-label="t(`health.group.${grp.g}`)"
          class="min-w-0 border-b last:border-b-0 md:border-b-0"
        >
          <h3 class="px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground">{{ t(`health.group.${grp.g}`) }}</h3>
          <ul class="pb-2">
            <li v-for="c in grp.checks" :key="c.id" class="flex gap-2.5 px-4 py-2">
              <component :is="icon(c).icon" :class="['mt-0.5 size-4 shrink-0', icon(c).cls]" aria-hidden="true" />
              <div class="min-w-0 flex-1 text-sm leading-snug">
                <div class="flex items-baseline justify-between gap-3">
                  <p class="min-w-0 font-medium">
                    {{ t(`health.check.${c.id}`) }}
                    <span class="sr-only"
                      >: {{ c.pass ? t('health.passed') : t(`health.severity.${c.severity}`) }}</span
                    >
                  </p>
                  <template v-if="!c.pass && fix(c)">
                    <RouterLink
                      v-if="fix(c)?.to"
                      :to="fix(c)!.to!"
                      class="-my-1.5 shrink-0 py-1.5 text-[13px] font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline"
                    >
                      {{ t('health.fix') }}
                    </RouterLink>
                    <a
                      v-else
                      :href="fix(c)!.href"
                      target="_blank"
                      rel="noopener"
                      class="-my-1.5 inline-flex shrink-0 items-center gap-1 py-1.5 text-[13px] font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline"
                    >
                      {{ t('health.fix') }}<ExternalLink class="size-3.5" aria-hidden="true" />
                    </a>
                  </template>
                </div>
                <p class="text-[13px] text-muted-foreground">{{ reason(c) }}</p>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </Card>
</template>
