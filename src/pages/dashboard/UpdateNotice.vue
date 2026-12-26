<script setup lang="ts">
import { ArrowUpCircle, ExternalLink, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { hostApi } from '@/api/ops'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import ReauthFields from '@/pages/modules/ReauthFields.vue'
import { useAuthStore } from '@/stores/auth'

/** New version of Bitstream, inside the service status card. Owners only: it asks before it installs. */
const { t } = useI18n()
const auth = useAuthStore()
const has2fa = computed(() => auth.user?.totp_enabled ?? false)

const q = useQuery({
  queryKey: ['system', 'update'],
  queryFn: hostApi.update,
  enabled: computed(() => auth.user?.group.builtin === 'owner'),
  // The panel restarts during an update: keep asking through the errors.
  refetchInterval: (x) => (x.state.data?.state === 'backup' || x.state.data?.state === 'installing' ? 3000 : 600_000),
  retry: false,
  meta: { silent: true },
})
const u = computed(() => q.data.value)
const busy = computed(() => u.value?.state === 'backup' || u.value?.state === 'installing')
// The new panel answers: load its screens.
watch(
  () => u.value?.version,
  (now, before) => before && now && now !== before && location.reload(),
)

const open = ref(false)
const password = ref('')
const code = ref('')
const errs = reactive({ password: '', code: '', form: '' })
function ask() {
  password.value = code.value = errs.password = errs.code = errs.form = ''
  open.value = true
}
const ready = computed(() => password.value !== '' && code.value.trim() !== '')
const start = useMutation({
  mutationFn: () => hostApi.startUpdate({ password: password.value, totp_code: code.value.trim() }),
  meta: { silent: true },
  onSuccess: async () => {
    open.value = false
    await q.refetch()
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    errs.password = c === 'invalid_password' ? t('errors.invalid_password') : ''
    errs.code = c === 'totp_invalid' || c === 'invalid_totp' ? t('errors.totp_invalid') : ''
    errs.form = errs.password || errs.code ? '' : c === 'setup_helper_unavailable' ? t('health.update.noHelper') : errorMessage(e)
  },
})
</script>

<template>
  <div v-if="u && (u.available || busy)" class="flex flex-wrap items-center gap-x-4 gap-y-3 border-t px-4 py-3.5" data-testid="update-notice">
    <LoaderCircle v-if="busy" class="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
    <TriangleAlert v-else-if="u.state === 'failed'" class="size-5 shrink-0 text-destructive" aria-hidden="true" />
    <ArrowUpCircle v-else class="size-5 shrink-0 text-primary" aria-hidden="true" />
    <div class="min-w-0 flex-1 basis-52 text-sm" role="status">
      <p class="font-semibold">
        {{ busy ? t('health.update.running') : u.state === 'failed' ? t('health.update.failed') : t('health.update.title', { version: u.available }) }}
      </p>
      <p class="text-[13px] text-muted-foreground">
        {{ busy ? t(`health.update.${u.state}`) : u.state === 'failed' ? t('health.update.failedBody') : t('health.update.current', { version: u.version }) }}
      </p>
    </div>
    <template v-if="!busy">
      <a
        :href="`https://github.com/bitstreamott/bitstream/releases/tag/${u.available}`"
        target="_blank"
        rel="noopener"
        class="inline-flex min-h-10 items-center gap-1 text-[13px] font-medium text-primary underline-offset-4 hover:underline md:min-h-8"
        >{{ t('health.update.notes') }}<ExternalLink class="size-3.5" aria-hidden="true"
      /></a>
      <Button @click="ask">{{ u.state === 'failed' ? t('health.update.retry') : t('health.update.go') }}</Button>
    </template>
    <p v-if="u.error" class="basis-full font-mono text-xs break-words text-destructive">{{ u.error }}</p>
    <pre
      v-else-if="u.lines.length && (busy || u.state === 'failed')"
      class="max-h-40 basis-full overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap"
      tabindex="0"
      :aria-label="t('health.update.log')"
      >{{ u.lines.join('\n') }}</pre
    >
  </div>

  <ResponsiveDialog v-model:open="open" role="alertdialog" :title="t('health.update.title', { version: u?.available ?? '' })" :description="t('health.update.ask')">
    <ul class="list-disc space-y-1 pl-5 text-sm">
      <li v-for="k in ['backup', 'restart', 'viewers', 'others']" :key="k">{{ t(`health.update.what.${k}`) }}</li>
    </ul>
    <p v-if="!has2fa" class="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      {{ t('health.update.need2fa') }}
      <RouterLink :to="{ name: 'profile' }" class="font-medium underline">{{ t('dbsec.open2fa') }}</RouterLink>
    </p>
    <form v-else id="update-confirm" class="mt-2 flex flex-col gap-4" @submit.prevent="ready && start.mutate()">
      <ReauthFields v-model:password="password" v-model:code="code" id-prefix="update" :password-error="errs.password" :code-error="errs.code" />
      <p v-if="errs.form" class="text-sm font-medium text-destructive" aria-live="assertive">{{ errs.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('health.update.later') }}</Button>
      <Button type="submit" form="update-confirm" size="lg" :disabled="!has2fa || !ready || start.isPending.value">{{ t('health.update.go') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
