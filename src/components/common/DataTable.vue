<script setup lang="ts" generic="T extends object">
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, ListChecks, Search, X } from '@lucide/vue'
import { useElementBounding, useEventListener, useStorage, useWindowSize } from '@vueuse/core'
import { computed, ref, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { nextSort, sortDirection, type Column } from './data-table'
import HeadLabel from './HeadLabel.vue'

/**
 * Server-side table. The parent owns the query: it binds page, perPage, sort and search
 * (ideally synced to the URL) and passes back rows and total.
 *
 * Slots:
 *   cell-<key>   { row, value }  custom cell
 *   toolbar                      filter controls next to the search box
 *   bulk         { keys, clear } bulk actions, shown while rows are selected
 *   actions      { row }         row buttons (last column on desktop, unless a column sets afterActions; card footer on phones)
 *   empty                        replaces the default "no results" text
 */
const props = withDefaults(
  defineProps<{
    columns: Column[]
    rows: T[]
    rowKey: Extract<keyof T, string>
    total: number
    loading?: boolean
    /** Old rows stay on screen while a new page, sort or search loads (keepPreviousData). Shows a thin bar. */
    refreshing?: boolean
    selectable?: boolean
    /** A click anywhere on the row toggles it (links, buttons and inputs keep their own click). */
    rowSelect?: boolean
    /** Persists the column chooser per table in localStorage. */
    storageKey?: string
    searchPlaceholder?: string
    perPageOptions?: number[]
    /** Accessible name of the table, e.g. "Live streams". */
    label: string
  }>(),
  { perPageOptions: () => [25, 50, 100, 250], storageKey: undefined, searchPlaceholder: undefined },
)

const page = defineModel<number>('page', { default: 1 })
const perPage = defineModel<number>('perPage', { default: 50 })
const sort = defineModel<string>('sort', { default: '' })
const search = defineModel<string>('search')
const selected = defineModel<(string | number)[]>('selected', { default: () => [] })

const { t } = useI18n()
const fmt = useFormat()
const slots = useSlots()

const hidden = useStorage<string[]>(
  `bs-table-cols:${props.storageKey ?? 'none'}`,
  props.columns.filter((c) => c.defaultHidden).map((c) => c.key),
)
const visible = computed(() => props.columns.filter((c) => !hidden.value.includes(c.key)))
// Desktop column order: the row actions slot in before afterActions columns.
const ACTIONS: Column = { key: '__actions', label: '' }
const ordered = computed(() => {
  const main = visible.value.filter((c) => !c.afterActions)
  const tail = visible.value.filter((c) => c.afterActions)
  return [...main, ...(slots.actions ? [ACTIONS] : []), ...tail]
})
// Pinned right only when it is the last column.
const pinActions = computed(() => ordered.value.at(-1) === ACTIONS)
function toggleColumn(key: string, on: boolean) {
  hidden.value = on ? hidden.value.filter((k) => k !== key) : [...hidden.value, key]
}

const keyOf = (row: T) => row[props.rowKey] as string | number
const valueFns = computed(() => new Map(props.columns.filter((c) => c.value).map((c) => [c.key, c.value!])))
const cell = (row: T, key: string) => {
  const f = valueFns.value.get(key)
  return f ? f(row as Record<string, unknown>) : (row as Record<string, unknown>)[key]
}

const pageKeys = computed(() => props.rows.map(keyOf))
const allSelected = computed(() => pageKeys.value.length > 0 && pageKeys.value.every((k) => selected.value.includes(k)))
const someSelected = computed(() => !allSelected.value && pageKeys.value.some((k) => selected.value.includes(k)))
function toggleAll(on: boolean) {
  selected.value = on
    ? [...new Set([...selected.value, ...pageKeys.value])]
    : selected.value.filter((k) => !pageKeys.value.includes(k))
}
function invertPage() {
  const page = new Set(pageKeys.value)
  const keep = selected.value.filter((k) => !page.has(k))
  selected.value = [...keep, ...pageKeys.value.filter((k) => !selected.value.includes(k))]
}

// Long tables grow with the page (no inner scroll); a floating button jumps to the end or back to the top.
const root = ref<HTMLElement | null>(null)
const box = useElementBounding(root)
const win = useWindowSize()
const tall = computed(() => box.height.value > win.height.value * 1.2)
const showToEnd = computed(() => tall.value && box.bottom.value > win.height.value + 80)
const showToTop = computed(() => tall.value && !showToEnd.value && box.top.value < -80)
// The page itself scrolls, so jump to its real top or bottom, not just the table's edges.
const jump = (where: 'start' | 'end') =>
  window.scrollTo({ top: where === 'end' ? document.documentElement.scrollHeight : 0, behavior: 'smooth' })

const interactive = (e: Event) => (e.target as HTMLElement).closest('a, button, input, select, textarea, label, [role=checkbox]')
function onRowClick(e: MouseEvent, key: string | number) {
  if (props.rowSelect && !interactive(e)) toggleRow(key, !selected.value.includes(key))
}
// Press on a row and move (or roll the wheel): every row from the first one to the row under the
// pointer takes the first row's new state. Recomputed from a snapshot, so moving back undoes.
const drag = ref<boolean | null>(null)
let base: (string | number)[] = []
let anchor = 0
let pointer = { x: 0, y: 0 }
function onRowDown(e: MouseEvent, i: number) {
  if (!props.rowSelect || e.button !== 0 || interactive(e)) return
  e.preventDefault() // no text selection while dragging
  base = [...selected.value]
  anchor = i
  pointer = { x: e.clientX, y: e.clientY }
  drag.value = !selected.value.includes(pageKeys.value[i]!)
  dragTo(i)
}
function dragTo(i: number) {
  const set = new Set(base)
  for (const k of pageKeys.value.slice(Math.min(anchor, i), Math.max(anchor, i) + 1)) {
    if (drag.value) set.add(k)
    else set.delete(k)
  }
  selected.value = [...set]
}
function track(e?: MouseEvent) {
  if (drag.value === null) return
  if (e) pointer = { x: e.clientX, y: e.clientY }
  const tr = document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('tr[data-row]')
  if (tr) dragTo(Number(tr.dataset.row))
}
useEventListener(window, 'mousemove', (e) => track(e))
useEventListener(window, 'scroll', () => track(), { capture: true, passive: true })
useEventListener(window, 'mouseup', () => (drag.value = null))
function toggleRow(key: string | number, on: boolean) {
  if (on === selected.value.includes(key)) return
  selected.value = on ? [...selected.value, key] : selected.value.filter((k) => k !== key)
}

const pages = computed(() => Math.max(1, Math.ceil(props.total / perPage.value)))
const from = computed(() => (props.total === 0 ? 0 : (page.value - 1) * perPage.value + 1))
const to = computed(() => Math.min(props.total, page.value * perPage.value))

const titleCol = computed(() => visible.value.find((c) => c.mobile === 'title') ?? visible.value[0])
const badgeCols = computed(() => visible.value.filter((c) => c.mobile === 'badge'))
const metaCols = computed(() =>
  visible.value.filter((c) => c !== titleCol.value && (c.mobile === 'meta' || c.mobile === undefined)),
)

// Fixed widths so skeleton rows read like text without changing between renders.
const SKEL_W = ['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5', 'w-3/5']

function onSearch(v: string) {
  search.value = v
  page.value = 1
}
</script>

<template>
  <div ref="root" class="flex flex-col gap-3">
    <!-- Toolbar -->
    <div class="flex flex-wrap items-center gap-2">
      <div v-if="search !== undefined" class="relative w-full sm:w-72">
        <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          :value="search"
          :placeholder="searchPlaceholder ?? t('table.search')"
          :aria-label="searchPlaceholder ?? t('table.search')"
          class="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8"
          @input="onSearch(($event.target as HTMLInputElement).value)"
        />
      </div>
      <DropdownMenu v-if="selectable && rows.length">
        <DropdownMenuTrigger as-child>
          <Button variant="outline" :class="'h-10 md:h-8'"><ListChecks /> {{ t('table.selectMenu') }} <ChevronDown class="opacity-60" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-60">
          <DropdownMenuItem @select="toggleAll(true)">{{ t('table.selectVisible', { count: fmt.number(rows.length) }) }}</DropdownMenuItem>
          <DropdownMenuItem :disabled="!allSelected && !someSelected" @select="toggleAll(false)">{{ t('table.deselectVisible') }}</DropdownMenuItem>
          <DropdownMenuItem @select="invertPage()">{{ t('table.invertVisible') }}</DropdownMenuItem>
          <template v-if="selected.length">
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="selected = []">{{ t('table.clearSelection') }}</DropdownMenuItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenu>
      <div class="flex flex-1 flex-wrap items-center gap-2">
        <slot name="toolbar" />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="outline" class="hidden md:inline-flex">
            <Columns3 /> {{ t('table.columns') }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-52">
          <DropdownMenuLabel>{{ t('table.showColumns') }}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            v-for="c in columns.filter((c) => c.hideable !== false)"
            :key="c.key"
            :model-value="!hidden.includes(c.key)"
            @update:model-value="(v: boolean) => toggleColumn(c.key, v)"
            @select.prevent
          >
            {{ c.label }}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <!-- Filters: their own row so they line up on wide screens -->
    <div v-if="$slots.filters" class="flex flex-wrap items-center gap-2">
      <slot name="filters" />
    </div>

    <!-- Bulk bar -->
    <div
      v-if="selectable && selected.length"
      class="flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-accent/50 px-3 py-2 text-sm"
      role="region"
      :aria-label="t('table.bulkActions')"
    >
      <span class="font-medium tabular">{{ t('table.selected', { count: fmt.number(selected.length) }, selected.length) }}</span>
      <div class="flex flex-1 flex-wrap items-center gap-2">
        <slot name="bulk" :keys="selected" :clear="() => (selected = [])" />
      </div>
      <Button variant="ghost" size="sm" @click="selected = []"><X /> {{ t('table.clearSelection') }}</Button>
    </div>

    <!-- Refetch with rows on screen: a thin bar instead of skeletons. Same height either way, so nothing moves. -->
    <div :class="['-my-[7px] h-0.5 overflow-hidden rounded-full', (refreshing || (loading && rows.length > 0)) && 'bs-progress']" aria-hidden="true" />
    <span v-if="loading && rows.length === 0" class="sr-only" role="status">{{ t('common.loading') }}</span>

    <!-- Desktop table -->
    <div class="hidden min-h-40 overflow-x-auto rounded-xl border bg-card md:block">
      <table class="w-full caption-bottom text-sm" :aria-busy="loading" :aria-rowcount="total">
        <caption class="sr-only">{{ label }}</caption>
        <thead class="sticky top-0 z-10 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
          <tr class="border-b">
            <th v-if="selectable" scope="col" class="w-10 px-2 2xl:px-3">
              <Checkbox
                :model-value="allSelected ? true : someSelected ? 'indeterminate' : false"
                :aria-label="t('table.selectPage')"
                @update:model-value="(v) => toggleAll(v === true)"
              />
            </th>
            <template v-for="c in ordered" :key="c.key">
            <th v-if="c === ACTIONS" scope="col" :class="['w-px bg-card px-3', pinActions && 'sticky right-0']"><span class="sr-only">{{ t('table.actions') }}</span></th>
            <th
              v-else
              scope="col"
              :aria-sort="c.sortable ? sortDirection(sort, c.key) : undefined"
              :class="['h-10 px-2 text-xs font-medium whitespace-nowrap text-muted-foreground 2xl:px-3', c.align === 'right' ? 'text-right' : 'text-left', c.class]"
            >
              <button
                v-if="c.sortable"
                type="button"
                class="-mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground"
                @click="sort = nextSort(sort, c.key)"
              >
                <HeadLabel :column="c" />
                <ArrowUp v-if="sortDirection(sort, c.key) === 'ascending'" class="size-3.5" aria-hidden="true" />
                <ArrowDown v-else-if="sortDirection(sort, c.key) === 'descending'" class="size-3.5" aria-hidden="true" />
                <ChevronsUpDown v-else class="size-3.5 opacity-50" aria-hidden="true" />
              </button>
              <HeadLabel v-else :column="c" />
            </th>
            </template>
          </tr>
        </thead>
        <tbody>
          <template v-if="loading && rows.length === 0">
            <tr v-for="i in 8" :key="i" class="h-12 border-b last:border-0">
              <td v-if="selectable" class="px-2 2xl:px-3"><Skeleton class="size-4" /></td>
              <td v-for="(c, ci) in ordered" :key="c.key" :class="['px-2 2xl:px-3', c.class]">
                <Skeleton v-if="c === ACTIONS" class="ml-auto size-7" />
                <Skeleton v-else :class="['h-4', SKEL_W[(i + ci) % SKEL_W.length], c.align === 'right' && 'ml-auto']" />
              </td>
            </tr>
          </template>
          <tr v-else-if="rows.length === 0">
            <td :colspan="visible.length + (selectable ? 1 : 0) + ($slots.actions ? 1 : 0)" class="px-3 py-12 text-center text-muted-foreground">
              <slot name="empty">{{ t('table.empty') }}</slot>
            </td>
          </tr>
          <tr
            v-for="(row, i) in rows"
            v-else
            :key="keyOf(row)"
            :data-row="i"
            :data-state="selected.includes(keyOf(row)) ? 'selected' : undefined"
            :class="[
              'group/row border-b transition-colors last:border-0 hover:bg-muted/40',
              rowSelect ? 'cursor-pointer data-[state=selected]:bg-primary/12 data-[state=selected]:hover:bg-primary/16' : 'data-[state=selected]:bg-accent/40',
            ]"
            @mousedown="onRowDown($event, i)"
          >
            <td v-if="selectable" class="px-2 2xl:px-3">
              <Checkbox
                :model-value="selected.includes(keyOf(row))"
                :aria-label="t('table.selectRow', { name: String(cell(row, titleCol?.key ?? rowKey)) })"
                @update:model-value="(v) => toggleRow(keyOf(row), v === true)"
              />
            </td>
            <template v-for="c in ordered" :key="c.key">
              <!-- Pinned right when last: on narrow screens (1366) the row actions stay in view while the table scrolls. -->
              <td
                v-if="c === ACTIONS"
                :class="['bg-card px-3 py-1.5 text-right whitespace-nowrap group-hover/row:bg-muted', pinActions && 'sticky right-0 shadow-[-8px_0_8px_-8px_rgb(0_0_0/0.15)]']"
              >
                <slot name="actions" :row="row" />
              </td>
              <!-- Tighter cells below 1536 px so wide lists fit a 1280 px laptop. -->
              <td v-else :class="['px-2 py-2.5 2xl:px-3', c.align === 'right' && 'text-right tabular', c.class]">
                <slot :name="`cell-${c.key}`" :row="row" :value="cell(row, c.key)">{{ cell(row, c.key) }}</slot>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Phone cards -->
    <ul class="flex flex-col gap-2 md:hidden" :aria-label="label" :aria-busy="loading">
      <template v-if="loading && rows.length === 0">
        <li v-for="i in 4" :key="i" class="rounded-xl border bg-card p-4">
          <Skeleton :class="['h-5', SKEL_W[i % SKEL_W.length]]" />
          <div v-if="metaCols.length" class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            <div v-for="c in metaCols.slice(0, 4)" :key="c.key"><Skeleton class="h-3 w-12" /><Skeleton class="mt-1.5 h-4 w-2/3" /></div>
          </div>
        </li>
      </template>
      <li v-else-if="rows.length === 0" class="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        <slot name="empty">{{ t('table.empty') }}</slot>
      </li>
      <li
        v-for="row in rows"
        v-else
        :key="keyOf(row)"
        :class="['rounded-xl border bg-card p-4', rowSelect && 'cursor-pointer', selected.includes(keyOf(row)) && (rowSelect ? 'border-primary/50 bg-primary/12' : 'border-primary/40 bg-accent/30')]"
        @click="onRowClick($event, keyOf(row))"
      >
        <div class="flex items-start gap-3">
          <Checkbox
            v-if="selectable"
            class="mt-0.5"
            :model-value="selected.includes(keyOf(row))"
            :aria-label="t('table.selectRow', { name: String(cell(row, titleCol?.key ?? rowKey)) })"
            @update:model-value="(v) => toggleRow(keyOf(row), v === true)"
          />
          <div class="min-w-0 flex-1 font-medium">
            <slot v-if="titleCol" :name="`cell-${titleCol.key}`" :row="row" :value="cell(row, titleCol.key)">{{ cell(row, titleCol.key) }}</slot>
          </div>
          <div v-for="c in badgeCols" :key="c.key" class="shrink-0">
            <slot :name="`cell-${c.key}`" :row="row" :value="cell(row, c.key)">{{ cell(row, c.key) }}</slot>
          </div>
        </div>
        <dl v-if="metaCols.length" class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div v-for="c in metaCols" :key="c.key" class="min-w-0">
            <dt class="text-xs text-muted-foreground">{{ c.label }}</dt>
            <dd class="truncate tabular">
              <slot :name="`cell-${c.key}`" :row="row" :value="cell(row, c.key)">{{ cell(row, c.key) }}</slot>
            </dd>
          </div>
        </dl>
        <div v-if="$slots.actions" class="mt-3 flex flex-wrap gap-2 border-t pt-3 [&_button]:min-h-10"><slot name="actions" :row="row" /></div>
      </li>
    </ul>

    <!-- Pagination -->
    <nav class="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground" :aria-label="t('table.pagination')">
      <div class="flex items-center gap-3">
      <DropdownMenu v-if="selectable && rows.length">
        <DropdownMenuTrigger as-child>
          <Button variant="outline" :class="'h-10 md:h-8'"><ListChecks /> {{ t('table.selectMenu') }} <ChevronDown class="opacity-60" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-60">
          <DropdownMenuItem @select="toggleAll(true)">{{ t('table.selectVisible', { count: fmt.number(rows.length) }) }}</DropdownMenuItem>
          <DropdownMenuItem :disabled="!allSelected && !someSelected" @select="toggleAll(false)">{{ t('table.deselectVisible') }}</DropdownMenuItem>
          <DropdownMenuItem @select="invertPage()">{{ t('table.invertVisible') }}</DropdownMenuItem>
          <template v-if="selected.length">
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="selected = []">{{ t('table.clearSelection') }}</DropdownMenuItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenu>
      <span class="tabular" aria-live="polite">{{ t('table.range', { from: fmt.number(from), to: fmt.number(to), total: fmt.number(total) }) }}</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="hidden sm:inline">{{ t('table.perPage') }}</span>
        <Select :model-value="String(perPage)" @update:model-value="(v) => { perPage = Number(v); page = 1 }">
          <SelectTrigger class="w-20" :aria-label="t('table.perPage')"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="n in perPageOptions" :key="n" :value="String(n)">{{ n }}</SelectItem>
          </SelectContent>
        </Select>
        <span class="tabular">{{ t('table.pageOf', { page: fmt.number(page), pages: fmt.number(pages) }) }}</span>
        <Button variant="outline" size="icon" class="size-10 md:size-8" :disabled="page <= 1" :aria-label="t('table.previous')" @click="page--">
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" class="size-10 md:size-8" :disabled="page >= pages" :aria-label="t('table.next')" @click="page++">
          <ChevronRight />
        </Button>
      </div>
    </nav>

    <Transition enter-from-class="opacity-0 translate-y-2" leave-to-class="opacity-0 translate-y-2" enter-active-class="transition duration-200" leave-active-class="transition duration-150">
      <Button
        v-if="showToEnd || showToTop"
        variant="secondary"
        size="sm"
        class="fixed right-4 bottom-20 z-30 h-10 rounded-full shadow-lg md:bottom-6"
        @click="jump(showToEnd ? 'end' : 'start')"
      >
        <component :is="showToEnd ? ArrowDownToLine : ArrowUpToLine" />
        {{ showToEnd ? t('table.toEnd') : t('table.toTop') }}
      </Button>
    </Transition>
  </div>
</template>
