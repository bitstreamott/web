<script setup lang="ts">
import { Check, ChevronDown, Copy, MessageCircle, Pencil, Share2 } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { linesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QrCode from '@/components/common/QrCode.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { copyText, fillTemplate, findPhone, formatPhone, lineStatus, normalizePhone, whatsappUrl } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'
import { useWaTemplate } from './whatsapp'

/**
 * Everything a client needs to start watching: Xtream login, QR code and a ready
 * WhatsApp message. Opened after create and from every line row. Playlist links: PlaylistDialog.
 */
const props = defineProps<{ line: Line | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const { template } = useWaTemplate()

const links = useQuery({
  queryKey: computed(() => ['lines', props.line?.id, 'links']),
  queryFn: () => linesApi.links(props.line!.id),
  enabled: computed(() => open.value && !!props.line),
  meta: { silent: true },
})

const qrOpen = ref(false)
const qrValue = computed(() => {
  const l = links.data.value
  return l ? JSON.stringify({ server: l.server_url, username: l.username, password: l.password }) : ''
})

const expires = computed(() => (props.line?.exp_date ? fmt.date(props.line.exp_date) : t('ops.lines.noExpiry')))
const message = computed(() => {
  const l = links.data.value
  if (!l || !props.line) return ''
  // Greet the person, not the login: "Olá Maria!", or just "Olá!" when no name was saved.
  const name = props.line.client_name?.trim()
  return fillTemplate(name ? template.value : template.value.replace(/[ \t]*\{name\}/g, ''), {
    name: name ?? '',
    server: l.server_url,
    url: l.server_url,
    username: l.username,
    password: l.password,
    m3u: l.m3u_plus,
    expires: expires.value,
  })
})
const phone = computed(() => normalizePhone(props.line?.client_phone || findPhone(props.line?.reseller_notes), auth.user?.phone_country_code))
const waLink = computed(() => whatsappUrl(message.value, phone.value))
const canShare = typeof navigator !== 'undefined' && 'share' in navigator

const copied = ref<'' | 'all' | 'message'>('')
let timer: ReturnType<typeof setTimeout> | undefined
async function copy(kind: 'all' | 'message') {
  const l = links.data.value
  if (!l) return
  await copyText(
    kind === 'message'
      ? message.value
      : `${t('ops.access.server')}: ${l.server_url}\n${t('ops.access.username')}: ${l.username}\n${t('ops.access.password')}: ${l.password}`,
  )
  copied.value = kind
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = ''), 2000)
}
async function share() {
  try {
    await navigator.share({ title: props.line?.username, text: message.value })
  } catch {
    // closed the share sheet
  }
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('ops.access.title', { name: line?.username ?? '' })" class="sm:max-w-3xl">
    <div v-if="line" class="flex flex-col gap-4 pb-2">
      <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <StatusBadge :status="lineStatus(line)" size="sm" />
        <span>{{ line.exp_date ? t('ops.lines.expiresOn', { date: expires }) : t('ops.lines.noExpiry') }}</span>
      </div>

      <QueryError v-if="links.error.value" :error="links.error.value" @retry="links.refetch()" />
      <div v-else class="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div class="flex min-w-0 flex-col gap-3">
          <template v-if="links.data.value">
            <CopyField :label="t('ops.access.server')" :value="links.data.value.server_url" mono />
            <CopyField :label="t('ops.access.username')" :value="links.data.value.username" mono />
            <CopyField :label="t('ops.access.password')" :value="links.data.value.password" mono />
            <Button variant="outline" class="h-10 self-start" @click="copy('all')">
              <Check v-if="copied === 'all'" class="text-success" /><Copy v-else />
              {{ copied === 'all' ? t('common.copied') : t('ops.common.copyAll') }}
            </Button>
          </template>
          <Skeleton v-for="i in 3" v-else :key="i" class="h-14 w-full" />
        </div>

        <!-- QR: right column on desktop, collapsible on phones -->
        <!-- A real button: the <summary> did not toggle on some phones (persona-reseller bug 5). -->
        <div class="rounded-xl border p-3 md:hidden">
          <button type="button" class="flex min-h-10 w-full items-center justify-between text-sm font-medium" :aria-expanded="qrOpen" aria-controls="acc-qr" @click="qrOpen = !qrOpen">
            {{ t('ops.access.showQr') }}
            <ChevronDown :class="['size-4 transition-transform', qrOpen && 'rotate-180']" aria-hidden="true" />
          </button>
          <div v-show="qrOpen" id="acc-qr" class="grid place-items-center pt-3">
            <QrCode :value="qrValue" :label="t('ops.access.qrLabel', { name: line.username ?? '' })" />
          </div>
        </div>
        <div class="hidden flex-col items-center gap-2 md:flex">
          <QrCode :value="qrValue" :label="t('ops.access.qrLabel', { name: line.username ?? '' })" />
          <p class="max-w-[220px] text-center text-xs text-muted-foreground">
            {{ t('ops.access.qrXtream') }}
          </p>
        </div>
      </div>

      <section class="rounded-xl border bg-muted/30 p-3" :aria-label="t('ops.access.message')">
        <div class="mb-2 flex items-center justify-between gap-2">
          <h3 class="text-sm font-medium">{{ t('ops.access.message') }}</h3>
          <Button variant="ghost" size="sm" as-child>
            <RouterLink :to="auth.role === 'reseller' ? '/account' : '/profile'"><Pencil /> {{ t('ops.access.editMessage') }}</RouterLink>
          </Button>
        </div>
        <p class="text-sm break-words whitespace-pre-line">{{ message }}</p>
        <p class="mt-2 text-xs text-muted-foreground">{{ phone ? t('ops.access.sendTo', { phone: formatPhone(phone) }) : t('ops.access.noPhone') }}</p>
      </section>
      <span class="sr-only" aria-live="polite">{{ copied ? t('toast.copied') : '' }}</span>
    </div>

    <template #footer>
      <Button v-if="canShare" variant="outline" size="lg" class="h-11 md:h-9" :disabled="!message" @click="share"><Share2 /> {{ t('ops.access.share') }}</Button>
      <Button variant="outline" size="lg" class="h-11 md:h-9" :disabled="!message" @click="copy('message')">
        <Check v-if="copied === 'message'" class="text-success" /><Copy v-else />
        {{ copied === 'message' ? t('common.copied') : t('ops.access.copyMessage') }}
      </Button>
      <Button size="lg" class="h-11 md:h-9" as-child :disabled="!message">
        <a :href="waLink" target="_blank" rel="noopener noreferrer" autofocus><MessageCircle /> {{ t('ops.access.sendWhatsapp') }}</a>
      </Button>
    </template>
  </ResponsiveDialog>
</template>
