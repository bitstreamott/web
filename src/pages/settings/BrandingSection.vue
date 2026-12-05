<script setup lang="ts">
// The owner's brand: name, logo, symbol, tone, login screen and support
// contact. The preview applies the draft tone only inside its own box until
// saved. The "Made with Bitstream" footer is not configurable here.
import { ImageUp, Trash2 } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { brandingApi, type BrandAsset } from '@/api/branding'
import type { Branding, BrandingUpdate } from '@/api/types'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import LandscapeArt from '@/components/auth/LandscapeArt.vue'
import ServiceLogo from '@/components/brand/ServiceLogo.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { confirm } from '@/composables/useConfirm'
import { applyTone, useBranding } from '@/composables/useBranding'

const { t } = useI18n()
const qc = useQueryClient()
const { brand, logo, mark, background } = useBranding()

type Tone = NonNullable<BrandingUpdate['tone']>
const TONES: { id: Tone; hue: number; chroma: number }[] = [
  { id: 'green', hue: 158, chroma: 1 },
  { id: 'teal', hue: 195, chroma: 1 },
  { id: 'blue', hue: 245, chroma: 1 },
  { id: 'indigo', hue: 275, chroma: 1 },
  { id: 'purple', hue: 305, chroma: 1 },
  { id: 'wine', hue: 355, chroma: 1 },
  { id: 'terracotta', hue: 40, chroma: 1 },
  { id: 'graphite', hue: 158, chroma: 0 },
]
const LAYOUTS = ['split', 'center', 'full'] as const
/** Yellows and lime greens lose contrast on the light theme: the slider jumps over them. */
const GAP = [70, 130] as const

type Draft = Required<Omit<BrandingUpdate, 'hue'>> & { hue: number }
const draft = reactive<Draft>({
  server_name: '',
  tone: 'green',
  hue: 158,
  login_layout: 'split',
  login_title: '',
  login_tagline: '',
  login_button: '',
  login_notice: '',
  login_footer: '',
  support_contact: '',
})
const fill = (b: Branding) =>
  Object.assign(draft, {
    server_name: b.server_name,
    tone: b.tone,
    hue: b.hue,
    login_layout: b.login_layout,
    login_title: b.login_title,
    login_tagline: b.login_tagline,
    login_button: b.login_button,
    login_notice: b.login_notice,
    login_footer: b.login_footer,
    support_contact: b.support_contact ?? '',
  })
watch(brand, (b) => b && fill(b), { immediate: true })

const chroma = computed(() => (draft.tone === 'graphite' ? 0 : 1))
const preview = ref<HTMLElement>()
watch([preview, () => draft.hue, chroma], () => preview.value && applyTone(preview.value, draft.hue, chroma.value), { immediate: true })

function pickTone(tn: (typeof TONES)[number]) {
  draft.tone = tn.id
  draft.hue = tn.hue
}
function slide(e: Event) {
  let h = Number((e.target as HTMLInputElement).value)
  if (h > GAP[0] && h < GAP[1]) h = h - GAP[0] < GAP[1] - h ? GAP[0] : GAP[1]
  draft.tone = TONES.find((x) => x.hue === h && x.chroma === 1)?.id ?? 'custom'
  draft.hue = h
  ;(e.target as HTMLInputElement).value = String(h)
}
const swatch = (hue: number, c = 1) => `oklch(0.55 ${0.13 * c} ${hue})`

const saved = (b: Branding) => {
  qc.setQueryData(['branding'], b)
  void qc.invalidateQueries({ queryKey: ['settings'] })
  applyTone(document.documentElement, b.hue, b.chroma)
}
const save = useMutation({
  mutationFn: () => {
    const body: BrandingUpdate = { ...draft, server_name: draft.server_name.trim() }
    if (draft.tone !== 'custom') delete body.hue
    return brandingApi.update(body)
  },
  onSuccess: (b) => {
    saved(b)
    fill(b)
    toast.success(t('ops.common.saved'))
  },
})

const upload = useMutation({
  mutationFn: ({ kind, file }: { kind: BrandAsset; file: File }) => brandingApi.upload(kind, file),
  onSuccess: (b) => {
    saved(b)
    toast.success(t('ops.common.saved'))
  },
})
const remove = useMutation({
  mutationFn: (kind: BrandAsset) => brandingApi.remove(kind),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['branding'] }),
})
function onFile(kind: BrandAsset, e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) upload.mutate({ kind, file })
}
async function onRemove(kind: BrandAsset) {
  if (await confirm({ title: t(`ops.settings.branding.${kind}.removeTitle`), description: t('ops.settings.branding.removeBody'), confirmText: t('ops.settings.branding.remove'), destructive: true }))
    remove.mutate(kind)
}
const assets = computed(() => [
  { kind: 'logo' as const, url: logo.value, accept: 'image/png,image/webp,image/jpeg,image/svg+xml' },
  { kind: 'mark' as const, url: mark.value, accept: 'image/png,image/webp,image/jpeg,image/svg+xml' },
  { kind: 'background' as const, url: background.value, accept: 'image/png,image/webp,image/jpeg' },
])
</script>

<template>
  <SkeletonForm v-if="!brand" :fields="6" />
  <template v-else>
    <Card>
      <form novalidate class="flex flex-col gap-4" @submit.prevent="save.mutate()">
        <CardHeader>
          <CardTitle>{{ t('ops.settings.sections.branding') }}</CardTitle>
          <CardDescription>{{ t('ops.settings.about.branding') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div class="flex min-w-0 flex-col gap-6">
            <div class="grid gap-1.5">
              <Label for="b-name">{{ t('ops.settings.branding.name') }}</Label>
              <Input id="b-name" v-model="draft.server_name" maxlength="128" required />
              <p class="text-xs text-muted-foreground">{{ t('ops.settings.branding.nameHint') }}</p>
            </div>

            <fieldset class="grid gap-3">
              <legend class="mb-2 text-sm font-medium">{{ t('ops.settings.branding.tone') }}</legend>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="tn in TONES"
                  :key="tn.id"
                  type="button"
                  :aria-pressed="draft.tone === tn.id"
                  class="flex h-9 items-center gap-2 rounded-full border px-3 text-sm aria-pressed:border-foreground aria-pressed:ring-1 aria-pressed:ring-foreground"
                  @click="pickTone(tn)"
                >
                  <span class="size-4 rounded-full" :style="{ background: swatch(tn.hue, tn.chroma) }" aria-hidden="true" />
                  {{ t(`ops.settings.branding.tones.${tn.id}`) }}
                </button>
              </div>
              <div class="grid gap-1.5">
                <Label for="b-hue">{{ t('ops.settings.branding.hue') }}</Label>
                <input
                  id="b-hue"
                  type="range"
                  min="0"
                  max="359"
                  :value="draft.hue"
                  class="bs-hue h-2 w-full cursor-pointer appearance-none rounded-full"
                  @input="slide"
                />
                <p class="text-xs text-muted-foreground">{{ t('ops.settings.branding.hueHint') }}</p>
              </div>
            </fieldset>

            <div class="grid gap-3 sm:grid-cols-3">
              <div v-for="a in assets" :key="a.kind" class="flex flex-col gap-2 rounded-lg border p-3">
                <span class="text-sm font-medium">{{ t(`ops.settings.branding.${a.kind}.label`) }}</span>
                <div class="grid h-16 place-items-center overflow-hidden rounded-md bg-muted">
                  <img v-if="a.url" :src="a.url" alt="" class="max-h-full max-w-full object-contain" />
                  <span v-else class="text-xs text-muted-foreground">{{ t('ops.settings.branding.none') }}</span>
                </div>
                <p class="text-xs text-muted-foreground">{{ t(`ops.settings.branding.${a.kind}.hint`) }}</p>
                <div class="mt-auto flex gap-1.5">
                  <Button as="label" variant="outline" size="sm" class="flex-1 cursor-pointer" :disabled="upload.isPending.value">
                    <ImageUp aria-hidden="true" /> {{ t('ops.settings.branding.upload') }}
                    <input type="file" class="sr-only" :accept="a.accept" @change="onFile(a.kind, $event)" />
                  </Button>
                  <Button v-if="a.url" type="button" variant="ghost" size="sm" :aria-label="t('ops.settings.branding.remove')" @click="onRemove(a.kind)"><Trash2 /></Button>
                </div>
              </div>
            </div>

            <fieldset class="grid gap-4">
              <legend class="mb-2 text-sm font-medium">{{ t('ops.settings.branding.login') }}</legend>
              <div class="grid grid-cols-3 gap-2" role="radiogroup" :aria-label="t('ops.settings.branding.layout')">
                <button
                  v-for="l in LAYOUTS"
                  :key="l"
                  type="button"
                  role="radio"
                  :aria-checked="draft.login_layout === l"
                  class="flex flex-col items-center gap-2 rounded-lg border p-2 text-xs aria-checked:border-primary aria-checked:ring-1 aria-checked:ring-primary"
                  @click="draft.login_layout = l"
                >
                  <span class="flex h-12 w-full overflow-hidden rounded bg-muted" aria-hidden="true">
                    <template v-if="l === 'split'"><span class="w-1/2 bg-primary/30" /><span class="m-auto h-6 w-6 rounded-sm bg-card" /></template>
                    <span v-else-if="l === 'center'" class="m-auto h-8 w-8 rounded-sm bg-card ring-1 ring-border" />
                    <span v-else class="flex size-full bg-primary/30"><span class="m-auto h-8 w-8 rounded-sm bg-card" /></span>
                  </span>
                  {{ t(`ops.settings.branding.layouts.${l}`) }}
                </button>
              </div>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="grid gap-1.5">
                  <Label for="b-title">{{ t('ops.settings.branding.loginTitle') }}</Label>
                  <Input id="b-title" v-model="draft.login_title" maxlength="80" :placeholder="draft.server_name" />
                </div>
                <div class="grid gap-1.5">
                  <Label for="b-button">{{ t('ops.settings.branding.loginButton') }}</Label>
                  <Input id="b-button" v-model="draft.login_button" maxlength="30" :placeholder="t('auth.login.submit')" />
                </div>
                <div class="grid gap-1.5 sm:col-span-2">
                  <Label for="b-tagline">{{ t('ops.settings.branding.loginTagline') }}</Label>
                  <Textarea id="b-tagline" v-model="draft.login_tagline" maxlength="200" rows="2" />
                </div>
                <div class="grid gap-1.5 sm:col-span-2">
                  <Label for="b-notice">{{ t('ops.settings.branding.loginNotice') }}</Label>
                  <Textarea id="b-notice" v-model="draft.login_notice" maxlength="200" rows="2" />
                  <p class="text-xs text-muted-foreground">{{ t('ops.settings.branding.loginNoticeHint') }}</p>
                </div>
                <div class="grid gap-1.5 sm:col-span-2">
                  <Label for="b-footer">{{ t('ops.settings.branding.loginFooter') }}</Label>
                  <Input id="b-footer" v-model="draft.login_footer" maxlength="120" />
                  <p class="text-xs text-muted-foreground">{{ t('ops.settings.branding.loginFooterHint') }}</p>
                </div>
              </div>
            </fieldset>

            <div class="grid gap-1.5">
              <Label for="b-support">{{ t('ops.settings.branding.support') }}</Label>
              <Input id="b-support" v-model="draft.support_contact" maxlength="200" />
              <p class="text-xs text-muted-foreground">{{ t('ops.settings.branding.supportHint') }}</p>
            </div>
          </div>

          <!-- Preview: the draft tone applies only inside this box until saved. -->
          <div class="lg:sticky lg:top-[calc(var(--sticky-top,3.5rem)+var(--page-head,0px)+1rem)] lg:self-start">
            <p class="mb-2 text-sm font-medium">{{ t('ops.settings.branding.preview') }}</p>
            <div ref="preview" class="bs-brand-scope overflow-hidden rounded-xl border bg-background text-foreground">
              <div class="relative h-24 overflow-hidden">
                <img v-if="background" :src="background" alt="" class="absolute inset-0 size-full object-cover" />
                <LandscapeArt v-else class="absolute inset-0" />
              </div>
              <div class="flex flex-col gap-3 p-4">
                <ServiceLogo size="sm" />
                <p class="font-semibold">{{ draft.login_title || draft.server_name }}</p>
                <p v-if="draft.login_tagline" class="text-xs text-muted-foreground">{{ draft.login_tagline }}</p>
                <span class="h-8 rounded-md border bg-card" aria-hidden="true" />
                <span class="grid h-9 place-items-center rounded-md bg-primary text-sm font-medium text-primary-foreground">
                  {{ draft.login_button || t('auth.login.submit') }}
                </span>
                <div class="flex items-center gap-2 rounded-md bg-sidebar-accent px-2 py-1.5 text-xs text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--sidebar-primary)]">
                  {{ t('ops.settings.branding.previewMenu') }}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
        <CardFooter class="mt-1 justify-end">
          <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value || !draft.server_name.trim()">{{ t('ops.common.saveChanges') }}</Button>
        </CardFooter>
      </form>
    </Card>
  </template>
</template>

<style scoped>
/* The full hue wheel at the theme's lightness, with the skipped range greyed out. */
.bs-hue {
  background: linear-gradient(
    to right,
    oklch(0.6 0.13 0),
    oklch(0.6 0.13 60) 19.4%,
    oklch(0.85 0 0) 19.5%,
    oklch(0.85 0 0) 36.1%,
    oklch(0.6 0.13 131) 36.2%,
    oklch(0.6 0.13 180),
    oklch(0.6 0.13 240),
    oklch(0.6 0.13 300),
    oklch(0.6 0.13 359)
  );
}
</style>
