<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Search } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Toolbar filter with a search box. Empty string means "all". The label stays visible inside the trigger. */
const props = defineProps<{
  label: string
  options: { value: string; label: string }[]
  /** Text of the empty choice (default "All"). */
  allLabel?: string
  /** No empty choice: one of the options must be picked. */
  required?: boolean
  /** Fill the width of the parent (form fields). */
  block?: boolean
}>()
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const open = ref(false)
const q = ref('')
/** Case and accent blind "contains". */
const fold = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const allText = computed(() => props.allLabel ?? t('content.filters.all'))
const current = computed(() => props.options.find((o) => o.value === model.value)?.label ?? allText.value)
const items = computed(() => (props.required ? props.options : [{ value: '', label: allText.value }, ...props.options]).filter((o) => fold(o.label).includes(fold(q.value.trim()))))

// Reopening with a choice made: center that choice in the list instead of starting at the top.
const list = ref<HTMLUListElement>()
watch(open, async (o) => {
  if (!o) return
  await nextTick()
  const ul = list.value
  const li = ul?.querySelector<HTMLElement>('[aria-selected="true"]')
  if (ul && li) ul.scrollTop = li.offsetTop - ul.clientHeight / 2 + li.offsetHeight / 2
})

function pick(v: string) {
  model.value = v
  open.value = false
  q.value = ''
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
variant="outline" role="combobox" :aria-label="label" :aria-expanded="open"
        :class="['h-10 justify-between gap-1 px-3 font-normal md:h-8', block ? 'w-full' : 'max-w-56', !block && model && 'border-primary/40 bg-accent/40']">
        <span class="truncate"><span class="text-muted-foreground">{{ label }}:</span> {{ current }}</span>
        <ChevronDown class="size-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>
    <PopoverContent class="w-(--reka-popover-trigger-width) min-w-64 gap-1 p-1" align="start">
      <div class="relative">
        <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          v-model="q"
          type="search"
          :placeholder="t('content.filters.search')"
          :aria-label="t('content.filters.search')"
          class="h-9 w-full rounded-md border border-input bg-transparent pr-2 pl-8 text-sm outline-none focus-visible:border-ring"
          @keydown.enter.prevent="items[0] && pick(items[0].value)"
        />
      </div>
      <ul ref="list" class="relative max-h-72 overflow-y-auto" role="listbox" :aria-label="label">
        <li v-for="o in items" :key="o.value || '__all'" role="option" :aria-selected="o.value === model">
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none" @click="pick(o.value)">
            <span class="truncate">{{ o.label }}</span>
            <Check v-if="o.value === model" class="ml-auto size-4 shrink-0" />
          </button>
        </li>
        <li v-if="!items.length" class="px-2 py-3 text-center text-sm text-muted-foreground">{{ t('content.filters.none') }}</li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
