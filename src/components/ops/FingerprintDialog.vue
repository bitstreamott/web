<script setup lang="ts">
import { Fingerprint } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { connectionsApi } from '@/api/ops'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Fingerprint (as XC_VM): a text on the picture of the live viewers of one channel or one client, for 10 seconds. */
const props = defineProps<{ target: { contentId?: number; lineId?: number; name: string } | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()

const f = reactive<{ type: 'username' | 'session' | 'message'; message: string; size: number; color: string; x: number; y: number }>({ type: 'username', message: '', size: 36, color: '#ffffff', x: 10, y: 10 })
watch(open, (v) => v && (f.message = ''))

const send = useMutation({
  mutationFn: () =>
    connectionsApi.fingerprint({
      content_id: props.target?.contentId,
      line_ids: props.target?.lineId ? [props.target.lineId] : undefined,
      type: f.type,
      message: f.type === 'message' ? f.message.trim() : undefined,
      font_size: Number(f.size),
      font_color: f.color,
      x: Number(f.x),
      y: Number(f.y),
    }),
  onSuccess: (r) => {
    if (r.sent === 0) toast.info(t('ops.fingerprint.none'))
    else toast.success(t('ops.fingerprint.sent', { count: r.sent }, r.sent))
    open.value = false
  },
})
const ok = () => (f.type !== 'message' || f.message.trim() !== '') && f.size >= 8 && f.size <= 200 && f.x >= 0 && f.y >= 0
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('ops.fingerprint.title', { name: target?.name ?? '' })" :description="t('ops.fingerprint.subtitle')">
    <form class="grid grid-cols-2 gap-4 pb-2" @submit.prevent="ok() && send.mutate()">
      <div class="col-span-2 flex flex-col gap-1.5">
        <label for="fp-type" class="text-sm font-medium">{{ t('ops.fingerprint.type') }}</label>
        <Select v-model="f.type">
          <SelectTrigger id="fp-type" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="k in ['username', 'session', 'message']" :key="k" :value="k">{{ t(`ops.fingerprint.types.${k}`) }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div v-if="f.type === 'message'" class="col-span-2 flex flex-col gap-1.5">
        <label for="fp-msg" class="text-sm font-medium">{{ t('ops.fingerprint.message') }}</label>
        <Input id="fp-msg" v-model="f.message" maxlength="100" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="fp-size" class="text-sm font-medium">{{ t('ops.fingerprint.size') }}</label>
        <Input id="fp-size" v-model.number="f.size" type="number" min="8" max="200" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="fp-color" class="text-sm font-medium">{{ t('ops.fingerprint.color') }}</label>
        <Input id="fp-color" v-model="f.color" type="color" class="p-1" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="fp-x" class="text-sm font-medium">{{ t('ops.fingerprint.x') }}</label>
        <Input id="fp-x" v-model.number="f.x" type="number" min="0" max="4000" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="fp-y" class="text-sm font-medium">{{ t('ops.fingerprint.y') }}</label>
        <Input id="fp-y" v-model.number="f.y" type="number" min="0" max="4000" />
      </div>
      <p class="col-span-2 text-[13px] text-muted-foreground">{{ t('ops.fingerprint.hint') }}</p>
      <Button type="submit" class="col-span-2" :disabled="!ok() || send.isPending.value"><Fingerprint /> {{ t('ops.fingerprint.send') }}</Button>
    </form>
  </ResponsiveDialog>
</template>
