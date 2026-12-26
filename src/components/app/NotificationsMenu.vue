<script setup lang="ts">
import { Bell, CheckCheck, Inbox } from '@lucide/vue'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useFormat } from '@/composables/useFormat'
import { useNotices } from '@/modules/notices'
import { useNotificationsStore, type AppNotification } from '@/stores/notifications'

const { t } = useI18n()
const fmt = useFormat()
const router = useRouter()
const store = useNotificationsStore()
const open = ref(false)
const notices = useNotices()
watch(notices, (v) => (store.notices = v), { immediate: true })

const severe = new Set<NonNullable<AppNotification['kind']>>(['stream_offline', 'node_offline'])

function openItem(n: AppNotification) {
  store.markRead(n.id)
  open.value = false
  if (n.to) void router.push(n.to)
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        variant="ghost"
        size="icon"
        class="relative size-10 rounded-full border bg-card"
        data-tour="alerts"
        :aria-label="store.unread ? t('shell.notificationsUnread', { count: store.unread }, store.unread) : t('shell.notifications')"
      >
        <Bell />
        <span
          v-if="store.unread"
          class="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular"
          aria-hidden="true"
          >{{ store.unread }}</span
        >
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" class="w-[min(24rem,calc(100vw-1.5rem))] p-0">
      <div class="flex items-center justify-between border-b px-4 py-3">
        <h2 class="text-sm font-semibold">{{ t('shell.notifications') }}</h2>
        <Button v-if="store.unread" variant="ghost" size="sm" @click="store.markAllRead()">
          <CheckCheck /> {{ t('shell.markAllRead') }}
        </Button>
      </div>
      <ul v-if="store.items.length" class="max-h-96 overflow-y-auto py-1">
        <li v-for="n in store.items" :key="n.id">
          <button
            type="button"
            class="flex w-full gap-3 px-4 py-2.5 text-left hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
            @click="openItem(n)"
          >
            <span
              :class="['mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : n.severe || (n.kind && severe.has(n.kind)) ? 'bg-destructive' : 'bg-primary']"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">
              <span :class="['block text-sm', !n.read && 'font-medium']">{{ n.text ?? t(`notifications.kinds.${n.kind}`, n.params ?? {}) }}</span>
              <span class="mt-0.5 block text-xs text-muted-foreground">
                <template v-if="n.from">{{ n.from }} · </template>{{ fmt.relative(n.at) }}<span v-if="!n.read" class="sr-only">, {{ t('shell.unread') }}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>
      <div v-else class="p-4">
        <EmptyState :icon="Inbox" :title="t('shell.noNotifications')" :description="t('shell.noNotificationsHint')" class="border-0 py-6" />
      </div>
      <div class="border-t p-2">
        <Button variant="ghost" class="w-full" @click="open = false; router.push('/alerts')">{{ t('shell.allAlerts') }}</Button>
      </div>
    </PopoverContent>
  </Popover>
</template>
