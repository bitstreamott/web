<script setup lang="ts">
import { KeyRound, LoaderCircle } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { backupDestinationsApi, type BackupDestination, type BackupDestinationInput, type BackupDestinationType } from '@/api/backupDestinations'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import CopyField from '@/components/common/CopyField.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import ReauthFields from '@/pages/modules/ReauthFields.vue'
import { useAuthStore } from '@/stores/auth'
import DestinationField from './DestinationField.vue'

/**
 * Adds or changes a place for backups. Secrets are never filled in: the panel does not return
 * them. Moving to another server or account asks for them again (the API enforces it).
 */
const props = defineProps<{ destination: BackupDestination | null }>()
const emit = defineEmits<{ saved: [BackupDestination] }>()
const open = defineModel<boolean>('open', { required: true })
const { t, te } = useI18n()
const auth = useAuthStore()

const TYPES: BackupDestinationType[] = ['s3', 'drive', 'sftp', 'onedrive', 'dropbox']
const blank = () => ({
  name: '',
  keep: 7,
  folder: 'bitstream',
  endpoint: '',
  region: '',
  bucket: '',
  access_key_id: '',
  secret_access_key: '',
  host: '',
  port: 22,
  user: '',
  password: '',
  private_key: '',
  host_key: '',
  client_id: '',
  client_secret: '',
  token: '',
})
const type = ref<BackupDestinationType>('s3')
const f = ref(blank())
const useKey = ref(false)
const found = ref<{ fingerprint: string; key_type: string } | null>(null)
const password = ref('')
const code = ref('')
const busy = ref(false)
const checking = ref(false)
const errors = ref<Record<string, string>>({})
const formError = ref('')

const oauth = computed(() => ['drive', 'onedrive', 'dropbox'].includes(type.value))
const command = computed(() => {
  const own = f.value.client_id.trim() ? ` "${f.value.client_id.trim()}" "${f.value.client_secret.trim()}"` : ''
  return `rclone authorize "${type.value}"${own}`
})
const kept = computed(() => (props.destination ? t('backupDestinations.form.unchanged') : undefined))
const ready = computed(() => password.value !== '' && (!auth.user?.totp_enabled || code.value.trim() !== ''))

// Also on close, so no secret stays in the page.
watch(open, () => {
  const d = props.destination
  f.value = Object.assign(blank(), d ? { ...d.config, name: d.name, keep: d.keep } : {})
  type.value = d?.type ?? 's3'
  useKey.value = false
  found.value = null
  password.value = code.value = formError.value = ''
  errors.value = {}
})

function hostChanged() {
  found.value = null
  f.value.host_key = ''
}

function showError(e: unknown) {
  if (e instanceof ApiError && e.code === 'invalid_password') errors.value = { password: t('errors.invalid_password') }
  else if (e instanceof ApiError && e.code === 'totp_invalid') errors.value = { totp_code: t('errors.totp_invalid') }
  else if (e instanceof ApiError && e.code === 'validation_failed') {
    errors.value = Object.fromEntries(
      Object.keys((e.details as { fields?: object } | null)?.fields ?? e.details ?? {}).map((k) => {
        const key = `backupDestinations.invalid.${k.replace('.', '_')}`
        return [k, te(key) ? t(key) : t(k.startsWith('secrets.') ? 'backupDestinations.invalid.secret' : 'validation.invalid')]
      }),
    )
    formError.value = errorMessage(e)
  } else formError.value = errorMessage(e)
}

async function checkHost() {
  errors.value = {}
  formError.value = ''
  checking.value = true
  try {
    found.value = await backupDestinationsApi.hostKey({ host: f.value.host.trim(), port: Number(f.value.port) })
  } catch (e) {
    showError(e)
  } finally {
    checking.value = false
  }
}

const pick = <K extends keyof ReturnType<typeof blank>>(...keys: K[]) => Object.fromEntries(keys.map((k) => [k, f.value[k]])) as Pick<ReturnType<typeof blank>, K>

async function save() {
  errors.value = {}
  formError.value = ''
  busy.value = true
  const config =
    type.value === 's3'
      ? pick('folder', 'endpoint', 'region', 'bucket', 'access_key_id')
      : type.value === 'sftp'
        ? { ...pick('folder', 'host', 'user', 'host_key'), port: Number(f.value.port) }
        : pick('folder', 'client_id')
  const secrets =
    type.value === 's3' ? pick('secret_access_key') : type.value === 'sftp' ? (useKey.value ? pick('private_key') : pick('password')) : pick('token', 'client_secret')
  const body = {
    name: f.value.name.trim() || t(`backupDestinations.types.${type.value}`),
    keep: Number(f.value.keep),
    config,
    secrets,
    password: password.value,
    totp_code: code.value.trim() || undefined,
  } satisfies BackupDestinationInput
  try {
    const d = props.destination ? await backupDestinationsApi.update(props.destination.id, body) : await backupDestinationsApi.create({ ...body, type: type.value })
    open.value = false
    emit('saved', d)
  } catch (e) {
    showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    class="sm:max-w-lg"
    :title="destination ? t('backupDestinations.form.editTitle', { name: destination.name }) : t('backupDestinations.form.addTitle')"
  >
    <form id="backup-destination" class="flex flex-col gap-4" @submit.prevent="ready && save()">
      <div class="grid gap-4 sm:grid-cols-2">
        <div v-if="!destination" class="flex flex-col gap-1.5">
          <label for="bd-type" class="text-sm font-medium">{{ t('backupDestinations.form.type') }}</label>
          <Select v-model="type">
            <SelectTrigger id="bd-type" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="x in TYPES" :key="x" :value="x">{{ t(`backupDestinations.types.${x}`) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DestinationField v-model="f.name" :label="t('backupDestinations.form.name')" :placeholder="t(`backupDestinations.types.${type}`)" :error="errors.name" />
      </div>

      <template v-if="type === 's3'">
        <DestinationField
          v-model="f.endpoint"
          plain
          :label="t('backupDestinations.form.endpoint')"
          :hint="t('backupDestinations.form.endpointHint')"
          placeholder="https://s3.example.com"
          :error="errors['config.endpoint']"
        />
        <div class="grid gap-4 sm:grid-cols-2">
          <DestinationField v-model="f.bucket" plain :label="t('backupDestinations.form.bucket')" :hint="t('backupDestinations.form.bucketHint')" :error="errors['config.bucket']" />
          <DestinationField v-model="f.region" plain :label="t('backupDestinations.form.region')" placeholder="us-east-1" :error="errors['config.region']" />
          <DestinationField v-model="f.access_key_id" plain :label="t('backupDestinations.form.accessKey')" :error="errors['config.access_key_id']" />
          <DestinationField v-model="f.secret_access_key" type="password" :label="t('backupDestinations.form.secretKey')" :hint="kept" :error="errors['secrets.secret_access_key']" />
        </div>
      </template>

      <template v-else-if="type === 'sftp'">
        <div class="grid grid-cols-[1fr_6rem] gap-4">
          <DestinationField v-model="f.host" plain :label="t('backupDestinations.form.host')" placeholder="sftp.example.com" :error="errors['config.host']" @input="hostChanged" />
          <DestinationField v-model="f.port" type="number" :label="t('backupDestinations.form.port')" :error="errors['config.port']" @input="hostChanged" />
        </div>
        <div class="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
          <template v-if="found">
            <p>{{ t('backupDestinations.form.fingerprint', { type: found.key_type }) }}</p>
            <p class="font-mono text-[13px] break-all">{{ found.fingerprint }}</p>
            <label class="flex min-h-10 items-center gap-2 font-medium md:min-h-0">
              <input type="checkbox" :checked="f.host_key === found.fingerprint" @change="f.host_key = ($event.target as HTMLInputElement).checked ? found.fingerprint : ''" />
              {{ t('backupDestinations.form.confirmKey') }}
            </label>
          </template>
          <template v-else>
            <p v-if="f.host_key">
              {{ t('backupDestinations.form.hostKeySaved') }} <span class="font-mono text-[13px] break-all">{{ f.host_key }}</span>
            </p>
            <Button type="button" variant="outline" class="h-10 self-start md:h-8" :disabled="!f.host.trim() || checking" @click="checkHost">
              <LoaderCircle v-if="checking" class="animate-spin" /><KeyRound v-else /> {{ t('backupDestinations.form.checkKey') }}
            </Button>
          </template>
          <p v-if="errors['config.host_key']" class="text-[13px] font-medium text-destructive">{{ errors['config.host_key'] }}</p>
        </div>
        <DestinationField v-model="f.user" plain :label="t('backupDestinations.form.user')" :error="errors['config.user']" />
        <DestinationField
          v-if="useKey"
          v-model="f.private_key"
          area
          :label="t('backupDestinations.form.privateKey')"
          :hint="t('backupDestinations.form.privateKeyHint')"
          placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
          :error="errors['secrets.private_key'] ?? errors['secrets.password']"
        />
        <DestinationField v-else v-model="f.password" type="password" :label="t('backupDestinations.form.password')" :hint="kept" :error="errors['secrets.password']" />
        <Button type="button" variant="link" class="-mt-2 h-auto self-start p-0" @click="useKey = !useKey">
          {{ useKey ? t('backupDestinations.form.usePassword') : t('backupDestinations.form.useKey') }}
        </Button>
      </template>

      <template v-if="oauth">
        <div class="flex flex-col gap-2">
          <p class="text-[13px] text-muted-foreground">
            {{ type === 'drive' ? t('backupDestinations.form.clientDrive') : t('backupDestinations.form.clientOptional') }}
            <a v-if="type === 'drive'" href="https://rclone.org/drive/#making-your-own-client-id" target="_blank" rel="noopener" class="underline underline-offset-4">{{
              t('backupDestinations.form.clientDriveLink')
            }}</a>
          </p>
          <div class="grid gap-4 sm:grid-cols-2">
            <DestinationField v-model="f.client_id" plain :label="t('backupDestinations.form.clientId')" :error="errors['config.client_id']" />
            <DestinationField v-model="f.client_secret" type="password" :label="t('backupDestinations.form.clientSecret')" :hint="kept" :error="errors['secrets.client_secret']" />
          </div>
        </div>
        <div class="flex flex-col gap-3 rounded-lg bg-muted p-3 text-sm">
          <p>{{ t('backupDestinations.form.steps') }}</p>
          <p>
            1. {{ t('backupDestinations.form.step1') }}
            <a href="https://rclone.org/downloads/" target="_blank" rel="noopener" class="underline underline-offset-4">{{ t('backupDestinations.form.step1Link') }}</a>
          </p>
          <p>2. {{ t('backupDestinations.form.step2') }}</p>
          <CopyField :label="t('backupDestinations.form.command')" :value="command" mono />
          <p>3. {{ t('backupDestinations.form.step3') }}</p>
          <DestinationField v-model="f.token" area :label="t('backupDestinations.form.token')" :hint="kept" placeholder='{"access_token":"...' :error="errors['secrets.token']" />
        </div>
      </template>

      <div class="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <DestinationField v-model="f.folder" plain :label="t('backupDestinations.form.folder')" :hint="t('backupDestinations.form.folderHint')" :error="errors['config.folder']" />
        <DestinationField v-model="f.keep" type="number" :label="t('backupDestinations.form.keep')" :error="errors.keep" />
      </div>
      <p class="-mt-2 text-[13px] text-muted-foreground">{{ t('backupDestinations.form.keepHint') }}</p>

      <fieldset class="flex flex-col gap-3 border-t pt-4">
        <legend class="sr-only">{{ t('backupDestinations.form.reauth') }}</legend>
        <ReauthFields v-model:password="password" v-model:code="code" id-prefix="bd" :password-error="errors.password" :code-error="errors.totp_code" />
      </fieldset>
      <p v-if="formError" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ formError }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="backup-destination" size="lg" :disabled="!ready || busy">
        <LoaderCircle v-if="busy" class="animate-spin" /> {{ t('backupDestinations.form.save') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
