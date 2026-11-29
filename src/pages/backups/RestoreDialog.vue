<script setup lang="ts">
import { History, TriangleAlert } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { backupsApi } from '@/api/ops'
import type { Backup } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'

/**
 * Restore replaces the whole database, so it asks for the word, the password again
 * and, with 2FA on, a code. The server signs everyone out afterwards.
 */
const props = defineProps<{ backup: Backup | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const WORD = 'RESTORE'
const needsCode = computed(() => auth.user?.totp_enabled ?? false)

const typed = ref('')
const password = ref('')
const code = ref('')
const errors = reactive({ password: '', code: '', form: '' })
watch(
  () => props.backup,
  () => {
    typed.value = password.value = code.value = ''
    errors.password = errors.code = errors.form = ''
  },
)
const open = computed({ get: () => props.backup !== null, set: (v) => !v && emit('close') })
const ready = computed(() => typed.value.trim().toUpperCase() === WORD && password.value !== '' && (!needsCode.value || code.value.trim() !== ''))

const restore = useMutation({
  mutationFn: (b: Backup) => backupsApi.restore(b.id, { password: password.value, totp_code: needsCode.value ? code.value.trim() : undefined }),
  meta: { silent: true },
  onMutate: () => (errors.password = errors.code = errors.form = ''),
  onSuccess: async () => {
    toast.success(t('ops.backups.restoreStarted'))
    emit('close')
    // The restore signs every session out. Go to the sign in page now instead of failing later.
    await auth.logout()
  },
  onError: (e) => {
    const code = e instanceof ApiError ? e.code : ''
    if (code === 'invalid_password') errors.password = t('errors.invalid_password')
    else if (code === 'totp_invalid' || code === 'invalid_totp') errors.code = t('errors.totp_invalid')
    else if (code === 'backup_not_local') errors.form = t('ops.backups.notLocal')
    else if (code === 'rate_limited') errors.form = t('ops.backups.restoreRateLimited')
    else errors.form = errorMessage(e)
  },
})

const inputCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    role="alertdialog"
    :title="backup ? t('ops.backups.restoreTitle', { name: backup.filename }) : ''"
    :description="backup ? t('ops.backups.restoreBody', { date: fmt.dateTime(backup.created_at) }) : undefined"
  >
    <form id="restore-backup" class="flex flex-col gap-4" @submit.prevent="ready && backup && restore.mutate(backup)">
      <p class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
        {{ t('ops.backups.restoreSteps') }}
      </p>
      <div class="flex flex-col gap-1.5">
        <label for="restore-word" class="text-sm font-medium">{{ t('ops.backups.restoreType', { word: WORD }) }}</label>
        <input id="restore-word" v-model="typed" autocomplete="off" autocapitalize="characters" spellcheck="false" :placeholder="WORD" :class="[inputCls, 'font-mono']" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="restore-pass" class="text-sm font-medium">{{ t('ops.backups.restorePassword') }}</label>
        <input
          id="restore-pass"
          v-model="password"
          type="password"
          autocomplete="current-password"
          :aria-invalid="Boolean(errors.password) || undefined"
          aria-describedby="restore-pass-error"
          :class="inputCls"
        />
        <p id="restore-pass-error" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ errors.password }}</p>
      </div>
      <div v-if="needsCode" class="flex flex-col gap-1.5">
        <label for="restore-code" class="text-sm font-medium">{{ t('ops.profile.twofa.codeOrRecovery') }}</label>
        <input
          id="restore-code"
          v-model="code"
          autocomplete="one-time-code"
          autocapitalize="off"
          spellcheck="false"
          :aria-invalid="Boolean(errors.code) || undefined"
          aria-describedby="restore-code-error"
          :class="[inputCls, 'font-mono']"
        />
        <p id="restore-code-error" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ errors.code }}</p>
      </div>
      <p v-if="errors.form" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ errors.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="emit('close')">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="restore-backup" size="lg" class="bg-destructive text-white hover:bg-destructive/90" :disabled="!ready || restore.isPending.value">
        <History /> {{ t('ops.backups.restoreConfirm') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
