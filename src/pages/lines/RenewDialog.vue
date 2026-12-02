<script setup lang="ts">
import { RotateCw } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { linesApi, packagesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useFormat } from '@/composables/useFormat'
import { addIsoDuration } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'
import { useDurationLabel } from './duration'
import NoCreditsBanner from './NoCreditsBanner.vue'
import LoadingRegion from '@/components/common/skeletons/LoadingRegion.vue'
import { Skeleton } from '@/components/ui/skeleton'

/** Duration chips, new expiry and cost before one confirm. Two taps from a row. */
const props = defineProps<{ line: Line | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const durationLabel = useDurationLabel()

const packages = useQuery({
  queryKey: ['packages', 'all'],
  queryFn: () => packagesApi.list({ per_page: 200 }).then((r) => r.data),
  enabled: open,
  staleTime: 60_000,
})
const sellable = computed(() => (packages.data.value ?? []).filter((p) => p.allow_official))

const packageId = ref('')
const periods = ref(1)
watch(open, (v) => {
  if (!v) return
  periods.value = 1
  packageId.value = props.line?.package_id ? String(props.line.package_id) : ''
})
watch(sellable, (list) => {
  if (!packageId.value && list[0]) packageId.value = String(list[0].id)
})
const pkg = computed(() => sellable.value.find((p) => String(p.id) === packageId.value))

const isReseller = computed(() => auth.role === 'reseller')
const cost = computed(() => (pkg.value?.official_credits ?? 0) * periods.value)
const balance = computed(() => auth.user?.credits ?? 0)
const short = computed(() => isReseller.value && cost.value > balance.value)
const priceOf = (n: number) => (pkg.value?.official_credits ?? 0) * n
// Still clickable (the message below says why), but visibly out of reach.
const tooDear = (n: number) => isReseller.value && priceOf(n) > balance.value
const newExpiry = computed(() => {
  if (!pkg.value?.official_duration || !props.line) return null
  const base = Math.max(Date.now(), props.line.exp_date ? new Date(props.line.exp_date).getTime() : 0)
  return addIsoDuration(new Date(base), pkg.value.official_duration, periods.value)
})

const renew = useMutation({
  mutationFn: () => linesApi.renew(props.line!.id, { periods: periods.value, package_id: pkg.value?.id }),
  onSuccess: (res) => {
    if (auth.user && res.line.owner.id === auth.user.id) auth.user.credits = res.owner_credits
    void qc.invalidateQueries({ queryKey: ['lines'] })
    toast.success(
      t('ops.renew.done', {
        name: res.line.username ?? '',
        date: res.line.exp_date ? fmt.date(res.line.exp_date) : t('ops.common.never'),
      }),
    )
    open.value = false
  },
})

const confirmText = computed(() => {
  if (!isReseller.value || cost.value === 0) return isReseller.value ? t('ops.renew.free') : t('ops.renew.confirm')
  return t('ops.renew.forCredits', { count: fmt.number(cost.value) }, cost.value)
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('ops.renew.title', { name: line?.username ?? '' })" :description="t('ops.renew.subtitle')">
    <div class="flex flex-col gap-4 pb-2">
      <NoCreditsBanner />
      <LoadingRegion v-if="packages.isPending.value" class="flex flex-col gap-1.5">
        <Skeleton class="h-5 w-24" />
        <Skeleton class="h-11 w-full rounded-lg md:h-9" />
      </LoadingRegion>
      <div v-else-if="sellable.length > 1" class="flex flex-col gap-1.5">
        <label for="renew-pkg" class="text-sm font-medium">{{ t('ops.lines.package') }}</label>
        <Select v-model="packageId">
          <SelectTrigger id="renew-pkg" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="p in sellable" :key="p.id" :value="String(p.id)">{{ p.name }}</SelectItem>
          </SelectContent>
        </Select>
        <p v-if="line?.package_id && pkg && pkg.id !== line.package_id" class="text-[13px] text-muted-foreground">{{ t('ops.renew.planChange') }}</p>
      </div>

      <fieldset>
        <legend class="mb-2 text-sm font-medium">{{ t('ops.renew.howLong') }}</legend>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            v-for="n in [1, 3, 6, 12]"
            :key="n"
            type="button"
            :aria-pressed="periods === n"
            :class="[
              'flex min-h-14 flex-col items-center justify-center rounded-lg border px-2 py-2 text-sm transition-colors',
              periods === n ? 'border-primary bg-accent text-accent-foreground ring-2 ring-primary/30' : 'hover:bg-muted',
              tooDear(n) && periods !== n && 'opacity-60',
            ]"
            @click="periods = n"
          >
            <span class="font-medium">{{ durationLabel(pkg?.official_duration, n) }}</span>
            <span v-if="pkg" class="text-xs text-muted-foreground tabular">
              {{ tooDear(n) ? t('ops.renew.missing', { count: fmt.number(priceOf(n) - balance) }, priceOf(n) - balance) : t('ops.lines.credits', { count: fmt.number(priceOf(n)) }, priceOf(n)) }}
            </span>
          </button>
        </div>
      </fieldset>

      <dl class="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3 text-sm">
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('ops.renew.newExpiry') }}</dt>
          <dd class="font-medium">{{ newExpiry ? fmt.date(newExpiry) : '-' }}</dd>
        </div>
        <div v-if="pkg">
          <dt class="text-xs text-muted-foreground">{{ t('ops.renew.cost') }}</dt>
          <dd class="font-medium tabular">{{ t('ops.lines.credits', { count: fmt.number(priceOf(periods)) }, priceOf(periods)) }}</dd>
        </div>
        <div v-if="isReseller && cost > 0">
          <dt class="text-xs text-muted-foreground">{{ t('ops.renew.balanceAfter') }}</dt>
          <dd :class="['font-medium tabular', short && 'text-destructive']">{{ fmt.number(balance - cost) }}</dd>
        </div>
      </dl>
      <p v-if="!isReseller && pkg && priceOf(periods) > 0" class="text-[13px] text-muted-foreground">{{ t('ops.renew.adminFree') }}</p>
      <p v-if="short" class="text-sm font-medium text-destructive" role="alert">
        {{ t('ops.renew.notEnough', { need: fmt.number(cost), have: fmt.number(balance) }, cost) }}
      </p>
    </div>
    <template #footer>
      <Button variant="outline" size="lg" class="h-11 md:h-9" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button size="lg" class="h-11 md:h-9" :disabled="!pkg || short || renew.isPending.value" @click="renew.mutate()">
        <RotateCw :class="renew.isPending.value && 'animate-spin'" /> {{ confirmText }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
