<script setup lang="ts">
import { Puzzle } from '@lucide/vue'
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { runAction } from './actions'
import { modText, moduleSlot, type ActionDef, type ActionTable, type Entry } from './sdk'

/** Actions of plugins: items in the menu of a row (with `row`), or buttons for the selected rows (with `ids`). */
const props = defineProps<{ table: ActionTable; row?: { id: number }; ids?: number[] }>()

function shown(e: Entry<ActionDef>) {
  if (!props.row) return e.def.bulk
  try {
    return e.def.when?.(props.row) ?? true
  } catch (err) {
    console.warn(`Bitstream module ${e.module}: when() of action "${e.def.id}" failed:`, err)
    return false
  }
}
const items = computed(() => moduleSlot(`action:${props.table}`).filter(shown))
</script>

<template>
  <template v-if="row">
    <DropdownMenuSeparator v-if="items.length" />
    <DropdownMenuItem v-for="a in items" :key="a.key" @select="runAction(a, [row.id])">
      <component :is="a.def.icon ?? Puzzle" /> {{ modText(a.module, a.def.label) }}
    </DropdownMenuItem>
  </template>
  <template v-else>
    <Button v-for="a in items" :key="a.key" size="sm" variant="outline" @click="runAction(a, ids ?? [])">
      <component :is="a.def.icon ?? Puzzle" /> {{ modText(a.module, a.def.label) }}
    </Button>
  </template>
</template>
