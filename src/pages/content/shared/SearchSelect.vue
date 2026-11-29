<script setup lang="ts">
import { Check, ChevronsUpDown, LoaderCircle, X } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
  ComboboxViewport,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { QK, type Option } from './lib'

/** Searchable select backed by the server. `fetch` gets the typed text (debounced) and returns options. */
const props = defineProps<{
  fetch: (q: string) => Promise<Option[]>
  /** Unique per data source, used for the query cache. */
  cacheKey: string
  /** Label of the current value, since it may not be in the current results. */
  selectedLabel?: string
  placeholder?: string
  id?: string
  ariaLabel?: string
  describedBy?: string
  clearable?: boolean
}>()
const model = defineModel<number | null>({ default: null })
const emit = defineEmits<{ pick: [Option] }>()
const { t } = useI18n()

const term = ref('')
const q = refDebounced(term, 250)
const open = ref(false)
const results = useQuery({
  queryKey: computed(() => [QK, 'search', props.cacheKey, q.value]),
  queryFn: () => props.fetch(q.value),
  enabled: open,
  staleTime: 30_000,
  // Keep the last results while the next search runs, so the list does not blink empty.
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const options = computed(() => results.data.value ?? [])
const known = ref(new Map<number, string>())
const display = (v: unknown) =>
  v == null ? '' : (known.value.get(v as number) ?? options.value.find((o) => o.value === v)?.label ?? props.selectedLabel ?? `#${Number(v)}`)

function select(v: unknown) {
  const o = options.value.find((x) => x.value === v)
  if (o) {
    known.value.set(o.value, o.label)
    emit('pick', o)
  }
  model.value = (v as number | null) ?? null
}
</script>

<template>
  <ComboboxRoot
    v-model:open="open"
    :model-value="model"
    ignore-filter
    open-on-click
    reset-search-term-on-blur
    class="relative"
    @update:model-value="select"
  >
    <ComboboxAnchor
      class="flex h-11 w-full items-center rounded-lg border border-input bg-card pr-1 text-base focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
    >
      <ComboboxInput
        :id="id"
        v-model="term"
        :display-value="display"
        :placeholder="placeholder ?? t('content.search.placeholder')"
        :aria-label="ariaLabel"
        :aria-describedby="describedBy"
        class="h-full min-w-0 flex-1 bg-transparent px-3 outline-none placeholder:text-muted-foreground"
      />
      <button
        v-if="clearable && model != null"
        type="button"
        class="grid size-8 place-items-center rounded-md text-muted-foreground hover:text-foreground"
        :aria-label="t('content.search.clear')"
        @click="select(null)"
      >
        <X class="size-4" />
      </button>
      <ComboboxTrigger class="grid size-8 place-items-center text-muted-foreground" :aria-label="t('content.search.open')">
        <!-- In-place refresh: old results stay listed while the new search runs. First load shows skeleton rows below. -->
        <LoaderCircle v-if="results.isFetching.value && !results.isPending.value" class="size-4 animate-spin" />
        <ChevronsUpDown v-else class="size-4" />
      </ComboboxTrigger>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper"
        :side-offset="4"
        class="z-50 max-h-72 w-(--reka-combobox-trigger-width) min-w-64 overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
      >
        <ComboboxViewport class="max-h-72 overflow-y-auto p-1">
          <SkeletonList v-if="results.isPending.value" dense :rows="5" />
          <ComboboxEmpty v-else class="px-2 py-4 text-center text-sm text-muted-foreground">
            {{ t('content.search.empty') }}
          </ComboboxEmpty>
          <ComboboxItem
            v-for="o in options"
            :key="o.value"
            :value="o.value"
            class="relative flex cursor-default items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-muted"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate">{{ o.label }}</span>
              <span v-if="o.hint" class="block truncate text-xs text-muted-foreground">{{ o.hint }}</span>
            </span>
            <ComboboxItemIndicator class="absolute right-2"><Check class="size-4" /></ComboboxItemIndicator>
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>
