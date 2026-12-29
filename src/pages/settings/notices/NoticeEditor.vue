<script setup lang="ts">
import { ImageUp, Trash2 } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { toastError } from '@/api/errors'
import { noticesApi, REASONS, type NoticeReason, type NoticeVideo } from '@/api/notices'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useBranding } from '@/composables/useBranding'
import { drawLayers, ICONS, MOTIONS, PALETTES, smallLogo, toPng, type NoticeFields } from '@/lib/notice-draw'
import NoticePreview from './NoticePreview.vue'

/** Makes a notice video, or opens one made here. The server encodes it after saving. */
const props = defineProps<{ video?: NoticeVideo }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const qc = useQueryClient()
const { brand } = useBranding()

const name = ref('')
const start = ref<NoticeReason>('offline')
const f = reactive<NoticeFields>({ brand: '', title: '', text: '', icon: 'offline', logo: '', ...PALETTES.green, motion: 'waves', duration_s: 8 })
function use(r: NoticeReason) {
  start.value = r
  Object.assign(f, { title: t(`notices.reason.${r}.title`), text: t(`notices.reason.${r}.text`), icon: r })
  name.value = t(`notices.reason.${r}.name`)
}
watch(
  open,
  (o) => {
    if (!o) return
    Object.assign(f, { brand: brand.value?.server_name ?? '', logo: '', ...PALETTES.green, motion: 'waves', duration_s: 8 })
    use('offline')
    if (props.video) {
      Object.assign(f, props.video.fields)
      name.value = props.video.name
    }
  },
  { immediate: true },
)

async function onLogo(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    f.logo = await smallLogo(file)
  } catch {
    toast.error(t('notices.editor.logoBad'))
  }
}

const save = useMutation({
  mutationFn: async () => {
    const l = await drawLayers(f)
    const [back, motion, front] = await Promise.all([toPng(l.back), toPng(l.motion), toPng(l.front)])
    return noticesApi.draw({ name: name.value.trim(), design: { motion: f.motion, duration_s: f.duration_s }, fields: { ...f }, back, motion, front }, props.video?.id)
  },
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['notice-videos'] })
    toast.success(t('notices.editor.saved'))
    open.value = false
  },
  onError: toastError,
})
const COLORS = ['back', 'shape', 'ink'] as const
const pill = 'h-10 rounded-lg border px-3 text-sm aria-checked:border-primary aria-checked:bg-primary/10 aria-checked:font-medium md:h-9'
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t(video ? 'notices.editor.edit' : 'notices.editor.new')" :description="t('notices.editor.hint')" class="sm:max-w-5xl">
    <form id="notice-form" class="grid gap-6 pb-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" @submit.prevent="save.mutate()">
      <!-- The preview comes first on phones and stays in sight while the fields scroll. -->
      <div class="sticky top-0 z-10 self-start bg-popover pb-2 lg:order-2">
        <NoticePreview :fields="f" :label="t('notices.editor.preview', { title: f.title })" />
      </div>
      <div class="flex min-w-0 flex-col gap-5">
        <div v-if="!video" class="grid gap-1.5">
          <span id="n-start" class="text-sm font-medium">{{ t('notices.editor.start') }}</span>
          <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="n-start">
            <button v-for="r in REASONS" :key="r" type="button" role="radio" :aria-checked="start === r" :class="pill" @click="use(r)">{{ t(`notices.reason.${r}.name`) }}</button>
          </div>
        </div>
        <div class="grid gap-1.5">
          <Label for="n-name">{{ t('notices.editor.name') }}</Label>
          <Input id="n-name" v-model="name" maxlength="80" required />
          <p class="text-xs text-muted-foreground">{{ t('notices.editor.nameHint') }}</p>
        </div>
        <div class="grid gap-1.5">
          <Label for="n-title">{{ t('notices.editor.title') }}</Label>
          <Input id="n-title" v-model="f.title" maxlength="80" required />
        </div>
        <div class="grid gap-1.5">
          <Label for="n-text">{{ t('notices.editor.text') }}</Label>
          <Textarea id="n-text" v-model="f.text" maxlength="200" rows="3" />
        </div>
        <div class="grid gap-1.5">
          <Label for="n-brand">{{ t('notices.editor.brand') }}</Label>
          <div class="flex gap-2">
            <Input id="n-brand" v-model="f.brand" maxlength="40" class="min-w-0 flex-1" :disabled="!!f.logo" />
            <Button as="label" variant="outline" class="h-9 cursor-pointer">
              <ImageUp aria-hidden="true" /> {{ t('notices.editor.logo') }}
              <input type="file" class="sr-only" accept="image/png,image/webp,image/jpeg" @change="onLogo" />
            </Button>
            <Button v-if="f.logo" type="button" variant="ghost" size="icon" class="size-9" :aria-label="t('notices.editor.logoRemove')" @click="f.logo = ''"><Trash2 /></Button>
          </div>
          <p class="text-xs text-muted-foreground">{{ t('notices.editor.brandHint') }}</p>
        </div>
        <div class="grid gap-1.5">
          <span id="n-icon" class="text-sm font-medium">{{ t('notices.editor.icon') }}</span>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="n-icon">
            <button v-for="i in ICONS" :key="i" type="button" role="radio" :aria-checked="f.icon === i" :class="pill" @click="f.icon = i">{{ t(`notices.editor.icons.${i}`) }}</button>
          </div>
        </div>
        <div class="grid gap-3">
          <span class="text-sm font-medium">{{ t('notices.editor.colors') }}</span>
          <div class="flex flex-wrap gap-2">
            <button v-for="(p, k) in PALETTES" :key="k" type="button" :class="[pill, 'flex items-center gap-2']" @click="Object.assign(f, p)">
              <span class="size-4 rounded-full border" :style="{ background: `linear-gradient(135deg, ${p.back} 50%, ${p.shape} 50%)` }" aria-hidden="true" />
              {{ t(`notices.editor.palette.${k}`) }}
            </button>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <label v-for="c in COLORS" :key="c" class="grid gap-1 text-[13px]">
              {{ t(`notices.editor.color.${c}`) }}
              <input v-model="f[c]" type="color" class="h-10 w-full cursor-pointer rounded-lg border bg-transparent p-1" />
            </label>
          </div>
        </div>
        <div class="grid gap-1.5">
          <span id="n-motion" class="text-sm font-medium">{{ t('notices.editor.motion') }}</span>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="n-motion">
            <button v-for="m in MOTIONS" :key="m" type="button" role="radio" :aria-checked="f.motion === m" :class="pill" @click="f.motion = m">{{ t(`notices.editor.motions.${m}`) }}</button>
          </div>
        </div>
        <div class="grid gap-1.5">
          <Label for="n-len">{{ t('notices.editor.length', { n: f.duration_s }) }}</Label>
          <input id="n-len" v-model.number="f.duration_s" type="range" min="5" max="15" step="1" class="h-8 w-full cursor-pointer accent-primary" />
          <p class="text-xs text-muted-foreground">{{ t('notices.editor.lengthHint') }}</p>
        </div>
      </div>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="notice-form" size="lg" :disabled="save.isPending.value || !name.trim() || !f.title.trim()">{{ t('notices.editor.save') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
