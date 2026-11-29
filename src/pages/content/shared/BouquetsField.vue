<script setup lang="ts">
import { Check, ChevronsUpDown, X } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { ComboboxAnchor, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxPortal, ComboboxRoot, ComboboxTrigger, ComboboxViewport } from 'reka-ui'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { membershipApi } from '@/api/content'
import type { MembershipKind } from '@/api/types'
import { QK, useBouquets } from './lib'

/**
 * Bouquets that contain this item: a search box with chips and checkmarks. The parent calls save(id)
 * right after its own save (new items get their id from the create).
 */
const props = defineProps<{ kind: MembershipKind; itemId: number | null }>()
const { t } = useI18n()
const qc = useQueryClient()
const bouquets = useBouquets()
const key = computed(() => [QK, 'membership', props.kind, props.itemId])
const current = useQuery({ queryKey: key, queryFn: () => membershipApi.get(props.kind, props.itemId!), enabled: computed(() => props.itemId != null) })

const picked = ref<number[]>([])
const baseline = ref('[]')
watch(
  () => current.data.value,
  (v) => {
    if (!v) return
    picked.value = [...v]
    baseline.value = JSON.stringify([...v].sort())
  },
  { immediate: true },
)
const dirty = computed(() => JSON.stringify([...picked.value].sort()) !== baseline.value)
const filter = ref('')
const fold = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const shown = computed(() => (bouquets.data.value ?? []).filter((b) => !filter.value || fold(b.name).includes(fold(filter.value))))
const names = computed(() => new Map((bouquets.data.value ?? []).map((b) => [b.id, b.name])))
const fid = useId()
// Saved items change right away; a new item keeps the choice until it is created.
function setPicked(ids: number[]) {
  picked.value = ids
  if (props.itemId != null) void save(props.itemId).then(() => toast.success(t('content.bouquetsField.saved')))
}

async function save(id: number) {
  if (!dirty.value && props.itemId != null) return
  if (props.itemId == null && !picked.value.length) return
  const saved = await membershipApi.set(props.kind, id, picked.value)
  qc.setQueryData([QK, 'membership', props.kind, id], saved)
  baseline.value = JSON.stringify([...saved].sort())
  void qc.invalidateQueries({ queryKey: [QK, 'bouquets'] })
}
defineExpose({ save, dirty })
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="fid" class="text-sm font-medium">{{ t('content.bouquetsField.label') }}</label>
    <p v-if="bouquets.isSuccess.value && !bouquets.data.value?.length" class="text-sm text-muted-foreground">
      {{ t('content.bouquets.noneYet') }} <RouterLink to="/bouquets" class="text-primary underline">{{ t('content.bouquetsField.open') }}</RouterLink>
    </p>
    <template v-else>
      <ComboboxRoot :model-value="picked" multiple ignore-filter open-on-click class="relative" @update:model-value="(v) => setPicked(v as unknown as number[])">
        <ComboboxAnchor
          class="flex min-h-11 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-card py-1 pr-1 pl-1.5 text-base focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:min-h-9 md:text-sm dark:bg-input/30"
        >
          <span v-for="id in picked" :key="id" class="inline-flex h-6 max-w-full items-center gap-0.5 rounded-md bg-muted pr-0.5 pl-2 text-xs font-medium">
            <span class="truncate">{{ names.get(id) ?? `#${id}` }}</span>
            <button
              type="button"
              class="grid size-5 place-items-center rounded text-muted-foreground hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              :aria-label="t('content.bouquetsField.remove', { name: names.get(id) ?? `#${id}` })"
              @click.stop="setPicked(picked.filter((x) => x !== id))"
            >
              <X class="size-3" aria-hidden="true" />
            </button>
          </span>
          <ComboboxInput
            :id="fid"
            v-model="filter"
            :placeholder="picked.length ? '' : t('content.bouquetsField.pick')"
            :aria-describedby="`${fid}-hint`"
            class="h-7 min-w-24 flex-1 bg-transparent px-1.5 outline-none placeholder:text-muted-foreground"
          />
          <ComboboxTrigger class="grid size-8 place-items-center text-muted-foreground md:size-7" :aria-label="t('picker.open')">
            <ChevronsUpDown class="size-4" />
          </ComboboxTrigger>
        </ComboboxAnchor>
        <ComboboxPortal>
          <ComboboxContent
            position="popper"
            :side-offset="4"
            class="z-50 max-h-72 w-(--reka-combobox-trigger-width) min-w-56 overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
          >
            <ComboboxViewport class="max-h-72 overflow-y-auto p-1">
              <p v-if="!shown.length" class="px-2 py-4 text-center text-sm text-muted-foreground">{{ t('picker.empty') }}</p>
              <ComboboxItem
                v-for="b in shown"
                :key="b.id"
                :value="b.id"
                class="relative flex cursor-default items-center rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-muted"
              >
                <span class="truncate">{{ b.name }}</span>
                <ComboboxItemIndicator class="absolute right-2"><Check class="size-4" /></ComboboxItemIndicator>
              </ComboboxItem>
            </ComboboxViewport>
          </ComboboxContent>
        </ComboboxPortal>
      </ComboboxRoot>
      <p v-if="!picked.length && (itemId == null || current.isSuccess.value)" :id="`${fid}-hint`" class="text-[13px] text-warning-foreground dark:text-warning" role="status">{{ t('content.bouquetsField.none') }}</p>
      <p v-else :id="`${fid}-hint`" class="text-[13px] text-muted-foreground">{{ itemId == null ? t('content.bouquetsField.hintNew') : t('content.bouquetsField.hint') }}</p>
    </template>
  </div>
</template>
