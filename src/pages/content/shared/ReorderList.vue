<script setup lang="ts" generic="T">
import { ChevronDown, ChevronUp, GripVertical } from '@lucide/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'

/**
 * Ordered list with three ways to move items (WCAG 2.5.7 needs a non-drag way):
 * drag the grip, the up/down buttons, or Alt+Up / Alt+Down while focus is inside a row.
 * ponytail: native HTML drag and drop, so touch uses the buttons. Add pointer dragging if phones need it.
 */
const props = defineProps<{
  items: T[]
  itemKey: (item: T, index: number) => string | number
  itemLabel: (item: T, index: number) => string
  dense?: boolean
  /** One-line rows in a single bordered list (table-like), arrows side by side. */
  compact?: boolean
}>()
/** The parent applies the move (plain array: moveItem(), vee-validate field array: move()). */
const emit = defineEmits<{ move: [from: number, to: number] }>()
const { t } = useI18n()

const armed = ref<number | null>(null)
const dragging = ref<number | null>(null)
const over = ref<number | null>(null)
const announce = ref('')

function move(from: number, to: number) {
  const it = props.items[from]
  if (to < 0 || to >= props.items.length || from === to || it === undefined) return
  emit('move', from, to)
  announce.value = t('content.reorder.moved', { name: props.itemLabel(it, from), position: to + 1, total: props.items.length })
}

function onKey(e: KeyboardEvent, i: number) {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  move(i, e.key === 'ArrowUp' ? i - 1 : i + 1)
}

function onDrop(i: number) {
  if (dragging.value !== null) move(dragging.value, i)
  dragging.value = over.value = armed.value = null
}
</script>

<template>
  <ol :class="compact ? 'divide-y overflow-hidden rounded-lg border bg-card' : 'flex flex-col gap-2'">
    <li
      v-for="(item, i) in items"
      :key="itemKey(item, i)"
      :draggable="armed === i"
      :class="[
        'flex gap-2 transition-colors',
        compact ? 'items-center px-2 py-1 hover:bg-muted/40' : ['items-start rounded-lg border bg-card', dense ? 'p-2' : 'p-2 sm:p-3'],
        dragging === i && 'opacity-50',
        over === i && dragging !== i && 'border-primary ring-2 ring-primary/30',
      ]"
      @keydown="onKey($event, i)"
      @dragstart="dragging = i"
      @dragover.prevent="over = i"
      @dragleave="over = over === i ? null : over"
      @drop.prevent="onDrop(i)"
      @dragend="dragging = over = armed = null"
    >
      <span
        class="hidden cursor-grab touch-none text-muted-foreground hover:text-foreground sm:block"
        aria-hidden="true"
        @pointerdown="armed = i"
        @pointerup="armed = null"
      >
        <GripVertical :class="['size-4', !compact && 'mt-1.5']" />
      </span>
      <span :class="['hidden w-6 shrink-0', !compact && 'mt-1']" class=" text-right sm:block text-xs font-medium text-muted-foreground tabular" aria-hidden="true">{{ i + 1 }}</span>
      <div class="min-w-0 flex-1"><slot :item="item" :index="i" /></div>
      <div :class="['flex shrink-0 gap-0.5', !compact && 'flex-col']">
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="i === 0"
          :aria-label="t('content.reorder.up', { name: itemLabel(item, i) })"
          @click="move(i, i - 1)"
        >
          <ChevronUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="i === items.length - 1"
          :aria-label="t('content.reorder.down', { name: itemLabel(item, i) })"
          @click="move(i, i + 1)"
        >
          <ChevronDown />
        </Button>
      </div>
    </li>
  </ol>
  <span class="sr-only" aria-live="polite">{{ announce }}</span>
</template>
