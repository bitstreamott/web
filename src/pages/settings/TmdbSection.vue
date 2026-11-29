<script setup lang="ts">
import { ExternalLink, Info, KeyRound, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { tmdbApi } from '@/api/content'
import type { TmdbSettings, TmdbSettingsUpdate } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { zodForm } from '@/lib/zod-form'

/** TMDB key, language and automatic matching. The key is write only. */
const { t } = useI18n()
const qc = useQueryClient()
const KEY = ['tmdb-settings']
const q = useQuery({ queryKey: KEY, queryFn: tmdbApi.settings, meta: { silent: true } })
const FOLLOW = 'follow'
const LANGS = ['en-US', 'pt-BR', 'es-ES', 'pt-PT', 'es-MX', 'fr-FR', 'de-DE', 'it-IT']

const form = useForm({
  initialValues: { api_key: '', language: FOLLOW, auto_match: true, min_confidence: '85' },
  validationSchema: zodForm(
    z.object({
      api_key: z.string().trim(),
      language: z.string(),
      auto_match: z.boolean(),
      min_confidence: z.string().refine((v) => /^\d+$/.test(v) && Number(v) >= 50 && Number(v) <= 100, 'ops.settings.tmdb.confidenceRange'),
    }),
  ),
})
const fill = (s: TmdbSettings) =>
  form.resetForm({ values: { api_key: '', language: s.language || FOLLOW, auto_match: s.auto_match, min_confidence: String(Math.round(s.min_confidence * 100)) } })
watch(() => q.data.value, (s) => s && fill(s), { immediate: true })

const save = useMutation({
  mutationFn: (body: TmdbSettingsUpdate) => tmdbApi.updateSettings(body),
  onSuccess: (s) => {
    qc.setQueryData(KEY, s)
    fill(s)
    toast.success(s.api_key_set && !s.key_checked ? t('ops.settings.tmdb.savedUnchecked') : t('ops.common.saved'))
  },
})
const submit = form.handleSubmit((v) => {
  const body: TmdbSettingsUpdate = { language: v.language === FOLLOW ? '' : v.language, auto_match: v.auto_match, min_confidence: Number(v.min_confidence) / 100 }
  if (v.api_key) body.api_key = v.api_key
  save.mutate(body)
})
async function removeKey() {
  if (await confirm({ title: t('ops.settings.tmdb.removeTitle'), description: t('ops.settings.tmdb.removeBody'), confirmText: t('ops.settings.tmdb.remove'), destructive: true }))
    save.mutate({ api_key: null })
}
const langOptions = () => [{ value: FOLLOW, label: t('ops.settings.tmdb.followPanel', { lang: q.data.value?.effective_language ?? '' }) }, ...LANGS.map((l) => ({ value: l, label: l }))]
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonForm v-else-if="q.isPending.value" :fields="4" />
  <template v-else>
    <Card>
      <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
        <CardHeader>
          <CardTitle>{{ t('ops.settings.tmdb.title') }}</CardTitle>
          <CardDescription>{{ t('ops.settings.tmdb.subtitle') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-5 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <FormInput
              name="api_key"
              type="password"
              autocomplete="off"
              :label="t('ops.settings.tmdb.apiKey')"
              :description="
                q.data.value?.api_key_set
                  ? t('ops.settings.tmdb.keySet', { hint: q.data.value.api_key_hint ?? '', type: q.data.value.key_type ?? '' })
                  : t('ops.settings.tmdb.keyMissing')
              "
              plain
            />
            <Button v-if="q.data.value?.api_key_set" type="button" variant="ghost" size="sm" class="mt-1" :disabled="save.isPending.value" @click="removeKey"><Trash2 /> {{ t('ops.settings.tmdb.remove') }}</Button>
          </div>
          <FormSelect name="language" :label="t('ops.settings.tmdb.language')" :description="t('ops.settings.tmdb.languageHint')" :options="langOptions()" />
          <FormInput name="min_confidence" inputmode="numeric" :label="t('ops.settings.tmdb.confidence')" :description="t('ops.settings.tmdb.confidenceHint')" />
          <FormSwitch class="sm:col-span-2" name="auto_match" :label="t('ops.settings.tmdb.autoMatch')" :description="t('ops.settings.tmdb.autoMatchHint')" />
        </CardContent>
        <CardFooter class="mt-1 justify-end">
          <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
        </CardFooter>
      </form>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2"><KeyRound class="size-4" aria-hidden="true" /> {{ t('ops.settings.tmdb.howTitle') }}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol class="list-decimal space-y-1.5 pl-5 text-sm">
          <li>{{ t('ops.settings.tmdb.how1') }} <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-primary underline">themoviedb.org <ExternalLink class="size-3" aria-hidden="true" /></a></li>
          <li>{{ t('ops.settings.tmdb.how2') }} <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-primary underline">Settings &gt; API <ExternalLink class="size-3" aria-hidden="true" /></a></li>
          <li>{{ t('ops.settings.tmdb.how3') }}</li>
          <li>{{ t('ops.settings.tmdb.how4') }}</li>
        </ol>
      </CardContent>
    </Card>

    <div class="flex gap-3 rounded-lg border bg-muted/40 p-3 text-[13px] text-muted-foreground" data-testid="tmdb-attribution">
      <Info class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <p class="font-medium text-foreground" lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        <p v-if="t('ops.settings.tmdb.attribution')">{{ t('ops.settings.tmdb.attribution') }}</p>
      </div>
    </div>
  </template>
</template>
