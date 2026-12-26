<script setup lang="ts">
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { useIsMobile } from '@/composables/useIsMobile'

/**
 * Dialog on desktop, bottom sheet on phones (drag handle, footer pinned at the bottom).
 * Use it for every form or action dialog so resellers get thumb-friendly sheets.
 */
defineProps<{ title: string; description?: string; class?: string; role?: 'dialog' | 'alertdialog' }>()
const open = defineModel<boolean>('open', { default: false })
const isMobile = useIsMobile()
</script>

<template>
  <Drawer v-if="isMobile" v-model:open="open">
    <DrawerContent :role="role ?? 'dialog'">
      <DrawerHeader class="text-left">
        <DrawerTitle>{{ title }}</DrawerTitle>
        <DrawerDescription v-if="description">{{ description }}</DrawerDescription>
      </DrawerHeader>
      <div v-if="$slots.default" class="overflow-y-auto px-4"><slot /></div>
      <DrawerFooter v-if="$slots.footer" class="pb-[max(1rem,env(safe-area-inset-bottom))] *:w-full">
        <slot name="footer" />
      </DrawerFooter>
    </DrawerContent>
  </Drawer>
  <Dialog v-else v-model:open="open">
    <!-- Long forms scroll inside the dialog, so the title and the buttons always stay on screen. -->
    <DialogContent :class="['max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-md', $props.class]" :role="role ?? 'dialog'">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription v-if="description">{{ description }}</DialogDescription>
      </DialogHeader>
      <div class="-mx-4 -my-1 min-h-0 overflow-x-hidden overflow-y-auto px-4 py-1"><slot /></div>
      <DialogFooter v-if="$slots.footer"><slot name="footer" /></DialogFooter>
    </DialogContent>
  </Dialog>
</template>
