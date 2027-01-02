<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { useField } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { bouquetsApi } from '@/api/content'
import { linesApi, usersApi } from '@/api/ops'
import type { Line } from '@/api/types'
import FormField from '@/components/form/FormField.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { useAuthStore } from '@/stores/auth'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import SearchSelect from '@/pages/content/shared/SearchSelect.vue'

/** Fields most people never change. Lives inside the parent's form (binds by name). */
const props = defineProps<{ showExpiry?: boolean; line?: Line }>()
const { t } = useI18n()
const auth = useAuthStore()
const admin = computed(() => auth.role === 'admin')

const bouquets = useQuery({ queryKey: ['bouquets', 'all'], queryFn: () => bouquetsApi.all(), staleTime: 60_000, meta: { silent: true } })
const owners = useQuery({
  queryKey: ['users', 'owners'],
  queryFn: () => usersApi.list({ role: 'reseller', per_page: 200, sort: 'username' }).then((r) => r.data),
  enabled: admin,
  staleTime: 60_000,
  meta: { silent: true },
})
const ownerOptions = computed(() => [
  { value: String(auth.user?.id ?? ''), label: t('ops.lines.ownerMe', { name: auth.user?.username ?? '' }) },
  ...(owners.data.value ?? []).map((u) => ({ value: String(u.id), label: u.username })),
])

const { value: bouquetIds, setValue: setBouquets } = useField<number[] | undefined>('bouquet_ids')
const { value: outputs, setValue: setOutputs } = useField<('ts' | 'm3u8' | 'mpd')[] | undefined>('allowed_outputs')
const OUTPUT_LABEL = { ts: 'TS', m3u8: 'HLS', mpd: 'DASH' } as const

// Lines of the same owner that count their own connections: the server takes no other.
const { value: ownerId } = useField<string | undefined>('owner_id')
const { value: countIn } = useField<number | null | undefined>('connections_line_id')
const owner = computed(() => Number(ownerId.value) || auth.user?.id)
const findLines = (q: string) =>
  linesApi
    .list({ q: q || undefined, owner_id: owner.value, per_page: 50, sort: 'username' })
    .then((r) => r.data.filter((l) => l.id !== props.line?.id && !l.connections_line_id).map((l) => ({ value: l.id, label: l.username ?? '' })))

function toggle<T>(list: T[] | undefined, item: T, on: boolean): T[] {
  const cur = list ?? []
  return on ? [...cur, item] : cur.filter((x) => x !== item)
}
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <FormSelect v-if="admin" name="owner_id" :label="t('ops.lines.owner')" :options="ownerOptions" :loading="owners.isPending.value" />
    <FormInput v-if="admin && showExpiry" name="exp_date" type="date" :label="t('ops.lines.expiryDate')" :description="t('ops.lines.expiryDateHint')" />
    <FormInput name="max_connections" inputmode="numeric" :label="t('ops.lines.maxConnections')" :description="t('ops.lines.maxConnectionsHint')" />
    <FormSelect
      name="connection_policy"
      :label="t('ops.lines.policy')"
      :options="[
        { value: 'kick_oldest', label: t('ops.lines.policyKick') },
        { value: 'reject', label: t('ops.lines.policyReject') },
      ]"
    />
    <FormField
      v-if="admin"
      v-slot="{ id, describedBy, onChange }"
      name="connections_line_id"
      class="sm:col-span-2"
      :label="t('ops.lines.countIn')"
      :description="countIn ? t('ops.lines.countInOn') : t('ops.lines.countInHint')"
    >
      <SearchSelect
        :id="id"
        :model-value="countIn ?? null"
        :fetch="findLines"
        :cache-key="`lines-${owner}-${line?.id ?? 0}`"
        :selected-label="line?.connections_line?.username"
        :placeholder="t('ops.lines.countInNone')"
        :described-by="describedBy"
        clearable
        @update:model-value="onChange"
      />
    </FormField>
    <FormSelect
      name="live_format"
      :label="t('ops.lines.live.format')"
      :description="t('ops.lines.live.hint')"
      :options="(['default', 'auto', 'hls', 'app'] as const).map((v) => ({ value: v, label: t(`ops.lines.live.${v}`) }))"
    />

    <fieldset class="sm:col-span-2">
      <legend class="mb-2 text-sm font-medium">{{ t('ops.lines.outputs') }}</legend>
      <p class="mb-2 text-[13px] text-muted-foreground">{{ t('ops.lines.outputsHint') }}</p>
      <div class="flex gap-4">
        <label v-for="o in ['ts', 'm3u8', 'mpd'] as const" :key="o" class="flex min-h-10 items-center gap-2 text-sm">
          <Checkbox :model-value="(outputs ?? []).includes(o)" @update:model-value="(v) => setOutputs(toggle(outputs, o, v === true))" />
          {{ OUTPUT_LABEL[o] }}
        </label>
      </div>
    </fieldset>

    <fieldset class="sm:col-span-2">
      <legend class="mb-2 text-sm font-medium">{{ t('ops.lines.bouquets') }}</legend>
      <p class="mb-2 text-[13px] text-muted-foreground">{{ t('ops.lines.bouquetsHint') }}</p>
      <p v-if="bouquets.isError.value || (bouquets.data.value && !bouquets.data.value.length)" class="text-sm text-muted-foreground">
        {{ t('ops.lines.noBouquets') }}
      </p>
      <div v-else class="grid max-h-56 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
        <SkeletonList v-if="bouquets.isPending.value" check :rows="4" class="contents" />
        <label v-for="b in bouquets.data.value ?? []" :key="b.id" class="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm hover:bg-muted/60">
          <Checkbox :model-value="(bouquetIds ?? []).includes(b.id)" @update:model-value="(v) => setBouquets(toggle(bouquetIds, b.id, v === true))" />
          <span class="truncate">{{ b.name }}</span>
        </label>
      </div>
    </fieldset>

    <FormTextarea name="allowed_ips" :rows="3" :label="t('ops.lines.allowedIps')" :description="t('ops.lines.allowedIpsHint')" placeholder="203.0.113.0/24" />
    <FormTextarea name="allowed_user_agents" :rows="3" :label="t('ops.lines.allowedUas')" :description="t('ops.lines.allowedUasHint')" placeholder="TiviMate/4.7.0" />
    <FormInput name="forced_country" plain :label="t('ops.lines.forcedCountry')" :description="t('ops.lines.forcedCountryHint')" placeholder="BR" />
    <FormSwitch v-if="admin" name="is_restreamer" :label="t('ops.lines.restreamer')" :description="t('ops.lines.restreamerHint')" />
    <FormSwitch name="hide_adult" :label="t('ops.lines.hideAdult')" :description="t('ops.lines.hideAdultHint')" />
    <FormTextarea v-if="admin" name="notes" :rows="2" class="sm:col-span-2" :label="t('ops.lines.adminNotes')" :description="t('ops.lines.adminNotesHint')" />
  </div>
</template>
