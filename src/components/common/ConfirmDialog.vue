<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { pendingConfirm, settleConfirm } from '@/composables/useConfirm'
import ResponsiveDialog from './ResponsiveDialog.vue'

/** Mounted once in the app layout. Pages call confirm() from @/composables/useConfirm. */
const { t } = useI18n()
const open = computed({
  get: () => pendingConfirm.value !== null,
  set: (v) => {
    if (!v) settleConfirm(false)
  },
})
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    role="alertdialog"
    :title="pendingConfirm?.title ?? ''"
    :description="pendingConfirm?.description"
  >
    <template #footer>
      <Button variant="outline" size="lg" @click="settleConfirm(false)">
        {{ pendingConfirm?.cancelText ?? t('common.cancel') }}
      </Button>
      <Button
        size="lg"
        :class="pendingConfirm?.destructive && 'bg-destructive text-white hover:bg-destructive/90'"
        @click="settleConfirm(true)"
      >
        {{ pendingConfirm?.confirmText }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
