<script setup lang="ts">
import { ChevronDown, CornerDownRight, GripVertical, Radio, Server } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { Node, TreeNode } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useFormat } from '@/composables/useFormat'

/**
 * Where the stream runs, as one drag and drop board. A server dropped on the source pulls from it,
 * dropped on another server relays from that one (parent_node_id), dropped on the tray is not used.
 * Every card has a "Pull from" menu with the same choices, for keyboards, screen readers and touch.
 * Cycles are impossible: a server cannot go under itself or under one of its own children.
 * ponytail: native HTML drag and drop only, touch uses the menu. Add pointer dragging if phones need it.
 */
const props = defineProps<{ nodes: Node[]; loading?: boolean }>()
// Proxies never run channels: they relay them from the servers they front (shown on those cards).
const servers = computed(() => props.nodes.filter((n) => n.role !== 'proxy'))
const proxiesOf = (id: number) =>
  props.nodes
    .filter((n) => n.role === 'proxy' && n.proxy_backends?.includes(id))
    .map((n) => n.name || n.hostname)
    .join(', ')
const tree = defineModel<TreeNode[]>({ required: true })
const { t } = useI18n()
const fmt = useFormat()

type Target = 'source' | 'tray' | number
const SOURCE = 'source'
const TRAY = 'tray'

const nameOf = (id: number) => {
  const n = props.nodes.find((x) => x.id === id)
  return n?.name || n?.hostname || `#${id}`
}
const entry = (id: number) => tree.value.find((n) => n.node_id === id)
const parentOf = (id: number) => entry(id)?.parent_node_id ?? null

function descendants(id: number): Set<number> {
  const out = new Set<number>()
  const walk = (p: number) =>
    tree.value.forEach((n) => {
      if (n.parent_node_id === p && !out.has(n.node_id)) {
        out.add(n.node_id)
        walk(n.node_id)
      }
    })
  walk(id)
  return out
}
const canDrop = (id: number, to: Target) => typeof to !== 'number' || (to !== id && !!entry(to) && !descendants(id).has(to))

const announce = ref('')
function place(id: number, to: Target) {
  if (!canDrop(id, to)) return
  const name = nameOf(id)
  if (to === TRAY) {
    if (!entry(id)) return
    // Its children move up to where it pulled from, so they keep running.
    const up = parentOf(id)
    tree.value = tree.value.filter((n) => n.node_id !== id).map((n) => (n.parent_node_id === id ? { ...n, parent_node_id: up } : n))
    announce.value = t('content.nodes.movedOut', { name })
    return
  }
  const parent = to === SOURCE ? null : to
  tree.value = entry(id)
    ? tree.value.map((n) => (n.node_id === id ? { ...n, parent_node_id: parent } : n))
    : [...tree.value, { node_id: id, parent_node_id: parent, may_pull_source: true, desired_state: 'running' }]
  announce.value = parent == null ? t('content.nodes.movedSource', { name }) : t('content.nodes.movedUnder', { name, parent: nameOf(parent) })
}
function setPull(id: number, v: boolean) {
  tree.value = tree.value.map((n) => (n.node_id === id ? { ...n, may_pull_source: v } : n))
}

/** Assigned servers in display order, children right under their parent. */
const rows = computed(() => {
  const out: { node: TreeNode; depth: number }[] = []
  const ids = new Set(tree.value.map((n) => n.node_id))
  const add = (parent: number | null, depth: number) =>
    tree.value
      .filter((n) => (parent == null ? n.parent_node_id == null || !ids.has(n.parent_node_id) : n.parent_node_id === parent))
      .forEach((n) => {
        out.push({ node: n, depth })
        add(n.node_id, depth + 1)
      })
  add(null, 0)
  return out
})
const unused = computed(() => servers.value.filter((n) => !entry(n.id)))

/** Server status: a colored dot plus the word from the Servers page. */
const STATES = ['online', 'offline', 'pending', 'maintenance', 'disabled'] as const
type Health = (typeof STATES)[number]
const health = (id: number): Health => {
  const s = props.nodes.find((x) => x.id === id)?.status
  return s && STATES.includes(s) ? s : 'offline'
}
const DOT: Record<Health, string> = { online: 'bg-success', pending: 'bg-info', maintenance: 'bg-warning', offline: 'bg-destructive', disabled: 'bg-muted-foreground/60' }
const liveOf = (id: number) => props.nodes.find((x) => x.id === id)?.live

// Drag state. `over` is the target under the pointer, `overOk` whether it accepts the drop.
const dragging = ref<number | null>(null)
const over = ref<Target | null>(null)
const overOk = ref(true)
function onDragStart(e: DragEvent, id: number) {
  dragging.value = id
  e.dataTransfer?.setData('text/plain', String(id))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onDragOver(e: DragEvent, to: Target) {
  if (dragging.value == null) return
  over.value = to
  overOk.value = canDrop(dragging.value, to)
  if (overOk.value) e.preventDefault()
  else if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
}
function onDragLeave(e: DragEvent, to: Target) {
  if (over.value === to && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as globalThis.Node | null)) over.value = null
}
function onDrop(to: Target) {
  if (dragging.value != null) place(dragging.value, to)
  onDragEnd()
}
function onDragEnd() {
  dragging.value = over.value = null
}
const isOver = (to: Target) => dragging.value != null && over.value === to
/** While dragging, cards the dragged server cannot go under look disabled. */
const blocked = (id: number) => dragging.value != null && dragging.value !== id && !canDrop(dragging.value, id)

const menuValue = (id: number) => (!entry(id) ? TRAY : parentOf(id) == null ? SOURCE : String(parentOf(id)))
const pick = (id: number, v: unknown) => place(id, v === SOURCE || v === TRAY ? v : Number(v))
const others = (id: number) => tree.value.filter((n) => n.node_id !== id)
</script>

<template>
  <div v-if="!loading && !nodes.length" class="flex flex-col items-start gap-2 rounded-lg border border-dashed p-4 text-sm">
    <p>{{ t('content.nodes.none') }}</p>
    <RouterLink to="/nodes" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('content.nodes.add') }}</RouterLink>
  </div>
  <div v-else class="flex flex-col gap-3">
    <p class="text-[13px] text-muted-foreground">{{ t('content.nodes.noDrag') }}</p>
    <p class="sr-only" aria-live="polite">{{ announce }}</p>

    <!-- The board: the source on top, everything dropped here runs the channel. -->
    <div
      :class="['flex flex-col gap-2 rounded-xl border bg-muted/30 p-2 transition-colors sm:p-3', isOver(SOURCE) && 'border-primary/50 bg-accent/40']"
      @dragover="onDragOver($event, SOURCE)"
      @dragleave="onDragLeave($event, SOURCE)"
      @drop.prevent="onDrop(SOURCE)"
    >
      <div
        :class="[
          'flex items-center gap-3 rounded-lg border border-dashed bg-card px-3 py-2.5 transition-all',
          isOver(SOURCE) ? 'border-primary ring-2 ring-primary/30' : 'border-border',
        ]"
      >
        <span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Radio class="size-4" aria-hidden="true" /></span>
        <span class="min-w-0">
          <span class="block text-sm font-medium">{{ t('content.nodes.source') }}</span>
          <span class="block text-xs text-muted-foreground">{{ t('content.nodes.sourceHint') }}</span>
        </span>
      </div>

      <p v-if="!rows.length" class="px-3 py-4 text-center text-[13px] text-muted-foreground">{{ t('content.nodes.emptyCanvas') }}</p>
      <ul class="flex flex-col gap-2 [--indent:1rem] sm:[--indent:1.75rem]">
        <li v-for="r in rows" :key="r.node.node_id" class="relative animate-in duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none" :style="{ paddingLeft: `calc(var(--indent) * ${r.depth})` }">
          <span
            v-if="r.depth"
            class="pointer-events-none absolute -top-2 h-[calc(1.5rem+0.5rem)] w-2.5 rounded-bl-md border-b-2 border-l-2 border-border"
            :style="{ left: `calc(var(--indent) * ${r.depth} - 0.75rem)` }"
            aria-hidden="true"
          />
          <article
            draggable="true"
            :aria-label="nameOf(r.node.node_id)"
            :class="[
              'group flex flex-col gap-2 rounded-lg border bg-card px-3 py-2.5 shadow-xs transition-all',
              dragging === r.node.node_id && 'opacity-40',
              blocked(r.node.node_id) && 'opacity-50',
              isOver(r.node.node_id) && (overOk ? 'border-primary ring-2 ring-primary/30' : 'border-dashed border-destructive/60'),
            ]"
            @dragstart.stop="onDragStart($event, r.node.node_id)"
            @dragend="onDragEnd"
            @dragover.stop="onDragOver($event, r.node.node_id)"
            @dragleave.stop="onDragLeave($event, r.node.node_id)"
            @drop.stop.prevent="onDrop(r.node.node_id)"
          >
            <p v-if="r.node.parent_node_id != null" class="-mb-1 flex items-center gap-1 text-xs text-muted-foreground">
              <CornerDownRight class="size-3" aria-hidden="true" /> {{ t('content.nodes.pullsFrom', { name: nameOf(r.node.parent_node_id) }) }}
            </p>
            <div class="flex items-center gap-3">
              <GripVertical class="hidden size-4 shrink-0 cursor-grab text-muted-foreground/70 group-hover:text-foreground sm:block" aria-hidden="true" />
              <span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Server class="size-4" aria-hidden="true" /></span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ nameOf(r.node.node_id) }}</span>
                <span class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span class="inline-flex items-center gap-1.5"><span :class="['size-2 rounded-full', DOT[health(r.node.node_id)]]" aria-hidden="true" />{{ t(`ops.nodes.states.${health(r.node.node_id)}`) }}</span>
                  <span v-if="liveOf(r.node.node_id)?.cpu_pct != null" class="tabular">
                    {{ t('content.nodes.load', { cpu: fmt.percent((liveOf(r.node.node_id)?.cpu_pct ?? 0) / 100, 0), clients: fmt.number(liveOf(r.node.node_id)?.clients ?? 0) }) }}
                  </span>
                  <span v-if="proxiesOf(r.node.node_id)">{{ t('ops.nodes.proxy.via', { names: proxiesOf(r.node.node_id) }) }}</span>
                </span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button variant="ghost" size="sm" class="shrink-0" :aria-label="t('content.nodes.pickFromFor', { name: nameOf(r.node.node_id) })">
                    <span class="hidden sm:inline">{{ t('content.nodes.pickFrom') }}</span><ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" class="min-w-52">
                  <DropdownMenuRadioGroup :model-value="menuValue(r.node.node_id)" @update:model-value="(v) => pick(r.node.node_id, v)">
                    <DropdownMenuRadioItem :value="SOURCE">{{ t('content.nodes.fromSource') }}</DropdownMenuRadioItem>
                    <template v-if="others(r.node.node_id).length">
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel class="text-xs font-normal text-muted-foreground">{{ t('content.nodes.otherServer') }}</DropdownMenuLabel>
                      <DropdownMenuRadioItem v-for="o in others(r.node.node_id)" :key="o.node_id" :value="String(o.node_id)" :disabled="!canDrop(r.node.node_id, o.node_id)">
                        {{ nameOf(o.node_id) }}
                      </DropdownMenuRadioItem>
                    </template>
                    <DropdownMenuSeparator />
                    <DropdownMenuRadioItem :value="TRAY">{{ t('content.nodes.tray') }}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <p v-if="isOver(r.node.node_id) && !overOk && dragging !== r.node.node_id" class="text-xs text-destructive" role="status">
              {{ t('content.nodes.cycle', { target: nameOf(r.node.node_id), name: nameOf(dragging!) }) }}
            </p>
            <label v-if="r.node.parent_node_id != null" class="flex cursor-pointer items-center gap-2 border-t pt-2 text-xs text-muted-foreground">
              <Switch class="scale-90" :model-value="r.node.may_pull_source !== false" @update:model-value="(v) => setPull(r.node.node_id, v)" />
              {{ t('content.nodes.mayPull', { name: nameOf(r.node.parent_node_id) }) }}
            </label>
          </article>
        </li>
      </ul>
    </div>

    <!-- The tray: servers that do not run this channel. -->
    <div
      :class="['flex flex-col gap-2 rounded-xl border border-dashed p-2 transition-colors sm:p-3', isOver(TRAY) && (overOk ? 'border-primary bg-accent/40' : 'border-destructive/60')]"
      @dragover="onDragOver($event, TRAY)"
      @dragleave="onDragLeave($event, TRAY)"
      @drop.prevent="onDrop(TRAY)"
    >
      <p class="px-1 text-xs font-medium text-muted-foreground">
        {{ t('content.nodes.tray') }}<span class="font-normal"> · {{ t('content.nodes.trayHint') }}</span>
      </p>
      <p v-if="servers.length && !unused.length" class="px-1 py-2 text-[13px] text-muted-foreground">{{ t('content.nodes.trayEmpty') }}</p>
      <ul class="grid gap-2 sm:grid-cols-2">
        <li v-for="n in unused" :key="n.id" class="animate-in duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none">
          <article
            draggable="true"
            :aria-label="nameOf(n.id)"
            :class="['group flex items-center gap-3 rounded-lg border bg-card/60 px-3 py-2 transition-all', dragging === n.id && 'opacity-40']"
            @dragstart="onDragStart($event, n.id)"
            @dragend="onDragEnd"
          >
            <GripVertical class="hidden size-4 shrink-0 cursor-grab text-muted-foreground/70 group-hover:text-foreground sm:block" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium text-muted-foreground">{{ nameOf(n.id) }}</span>
              <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span :class="['size-2 rounded-full', DOT[health(n.id)]]" aria-hidden="true" />{{ t(`ops.nodes.states.${health(n.id)}`) }}</span>
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <Button variant="ghost" size="sm" class="shrink-0" :aria-label="t('content.nodes.pickFromFor', { name: nameOf(n.id) })">
                  <span class="hidden sm:inline">{{ t('content.nodes.pickFrom') }}</span><ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="min-w-52">
                <DropdownMenuRadioGroup :model-value="TRAY" @update:model-value="(v) => pick(n.id, v)">
                  <DropdownMenuRadioItem :value="SOURCE">{{ t('content.nodes.fromSource') }}</DropdownMenuRadioItem>
                  <template v-if="tree.length">
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel class="text-xs font-normal text-muted-foreground">{{ t('content.nodes.otherServer') }}</DropdownMenuLabel>
                    <DropdownMenuRadioItem v-for="o in tree" :key="o.node_id" :value="String(o.node_id)">{{ nameOf(o.node_id) }}</DropdownMenuRadioItem>
                  </template>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioItem :value="TRAY">{{ t('content.nodes.tray') }}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </article>
        </li>
      </ul>
    </div>
  </div>
</template>
