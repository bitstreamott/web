<script setup lang="ts">
import { ArrowLeft, Check, CheckCheck, CircleCheck, RotateCcw, Send } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { ticketsApi } from '@/api/ops'
import type { Ticket, TicketMessage } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import TicketBadges from './TicketBadges.vue'

const { t } = useI18n()
const fmt = useFormat()
const route = useRoute()
const qc = useQueryClient()
const auth = useAuthStore()
const id = computed(() => Number(route.params.id))
const key = computed(() => ['ops', 'ticket', id.value])

const q = useQuery({
  queryKey: key,
  queryFn: () => ticketsApi.get(id.value),
  refetchInterval: 20_000,
  meta: { silent: true },
})
const ticket = computed(() => q.data.value)
const isAdmin = computed(() => auth.role === 'admin')
const mine = (m: TicketMessage) => m.author?.id === auth.user?.id

// Opening the ticket marks it read on the server; refresh the inbox badges.
watch(
  () => ticket.value?.id,
  (v) => v && void qc.invalidateQueries({ queryKey: ['ops', 'tickets'] }),
)

// Keep the newest message in view.
const thread = ref<HTMLElement>()
watch(
  () => ticket.value?.messages.length,
  async () => {
    await nextTick()
    thread.value?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  },
)

const body = ref('')
const reply = useMutation({
  mutationFn: (text: string) => ticketsApi.reply(id.value, text),
  // Optimistic: the bubble shows at once, and comes back if the send fails.
  onMutate: async (text) => {
    await qc.cancelQueries({ queryKey: key.value })
    const prev = qc.getQueryData<Ticket>(key.value)
    if (prev && auth.user)
      qc.setQueryData<Ticket>(key.value, {
        ...prev,
        messages: [
          ...prev.messages,
          { id: -Date.now(), body: text, created_at: new Date().toISOString(), author: { id: auth.user.id, username: auth.user.username, role: auth.user.role } },
        ],
      })
    body.value = ''
    return { prev, text }
  },
  onError: (_e, _v, ctx) => {
    if (ctx?.prev) qc.setQueryData(key.value, ctx.prev)
    if (ctx) body.value = ctx.text
  },
  onSuccess: () => toast.success(t('ops.tickets.thread.sent')),
  onSettled: () => void qc.invalidateQueries({ queryKey: key.value }),
})
function send() {
  const text = body.value.trim()
  if (text && !reply.isPending.value) reply.mutate(text)
}

const update = useMutation({
  mutationFn: (patch: Partial<Pick<Ticket, 'status' | 'priority'>>) => ticketsApi.update(id.value, patch),
  onSuccess: (tk, patch) => {
    qc.setQueryData(key.value, tk)
    void qc.invalidateQueries({ queryKey: ['ops', 'tickets'] })
    if (patch.priority) toast.success(t('ops.tickets.thread.priorityChanged', { priority: t(`ops.tickets.priorities.${patch.priority}`) }))
    else toast.success(patch.status === 'closed' ? t('ops.tickets.thread.closed') : t('ops.tickets.thread.reopened'))
  },
})
async function close() {
  const ok = await confirm({ title: t('ops.tickets.thread.closeTitle'), description: t('ops.tickets.thread.closeBody'), confirmText: t('ops.tickets.thread.close') })
  if (ok) update.mutate({ status: 'closed' })
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col">
    <Button variant="ghost" size="sm" as-child class="mb-2 -ml-2 self-start">
      <RouterLink to="/tickets"><ArrowLeft /> {{ auth.role === 'reseller' ? t('navReseller.tickets') : t('nav.tickets') }}</RouterLink>
    </Button>

    <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
    <template v-else-if="!ticket">
      <Skeleton class="mb-2 h-8 w-2/3" />
      <Skeleton class="mb-8 h-4 w-1/3" />
      <Skeleton v-for="i in 3" :key="i" :class="['mb-3 h-16 w-3/4 rounded-2xl', i % 2 === 0 && 'self-end']" />
    </template>
    <template v-else>
      <PageHeader :title="ticket.subject">
        <template #meta>
          <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <TicketBadges :status="ticket.status" />
            <TicketBadges v-if="!isAdmin" :priority="ticket.priority" />
            <span>{{ t('ops.tickets.thread.opened', { when: fmt.relative(ticket.created_at), name: ticket.user.username }) }}</span>
          </div>
        </template>
        <template #actions>
          <Select
            v-if="isAdmin"
            :model-value="ticket.priority ?? 'normal'"
            @update:model-value="(v) => update.mutate({ priority: v as Ticket['priority'] })"
          >
            <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.tickets.priority')">
              <SelectValue>
                <span class="text-muted-foreground">{{ t('ops.tickets.priority') }}:</span> {{ t(`ops.tickets.priorities.${ticket.priority ?? 'normal'}`) }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="p in ['low', 'normal', 'high'] as const" :key="p" :value="p">{{ t(`ops.tickets.priorities.${p}`) }}</SelectItem>
            </SelectContent>
          </Select>
          <Button v-if="ticket.status !== 'closed'" variant="outline" class="h-10 md:h-8" :disabled="update.isPending.value" @click="close">
            <CircleCheck /> {{ t('ops.tickets.thread.close') }}
          </Button>
          <Button v-else-if="isAdmin" variant="outline" class="h-10 md:h-8" :disabled="update.isPending.value" @click="update.mutate({ status: 'open' })">
            <RotateCcw /> {{ t('ops.tickets.thread.reopen') }}
          </Button>
        </template>
      </PageHeader>

      <ol ref="thread" class="flex flex-col gap-3" :aria-label="t('ops.tickets.thread.conversation')">
        <li v-for="m in ticket.messages" :key="m.id" :class="['flex max-w-[85%] flex-col gap-1', mine(m) ? 'items-end self-end' : 'items-start self-start']">
          <span class="px-1 text-xs text-muted-foreground">
            <span class="font-medium text-foreground">{{ mine(m) ? t('ops.tickets.thread.you') : m.author?.username }}</span>
            ·
            <time v-if="m.created_at" :datetime="m.created_at" :title="fmt.dateTime(m.created_at)">{{ fmt.relative(m.created_at) }}</time>
          </span>
          <div
            :class="[
              'rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap md:text-sm',
              mine(m) ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border bg-card',
              m.id !== undefined && m.id < 0 && 'opacity-70',
            ]"
          >{{ m.body }}</div>
          <span v-if="mine(m) && m.id !== undefined && m.id > 0" class="inline-flex items-center gap-1 px-1 text-[11px] text-muted-foreground">
            <template v-if="m.read_at"><CheckCheck class="size-3.5 text-success" aria-hidden="true" /> {{ t('ops.tickets.thread.read') }}</template>
            <template v-else><Check class="size-3.5" aria-hidden="true" /> {{ t('ops.tickets.thread.notRead') }}</template>
          </span>
        </li>
      </ol>

      <p v-if="ticket.status === 'closed'" class="mt-6 text-center text-sm text-muted-foreground">{{ t('ops.tickets.thread.closedNote') }}</p>

      <form class="sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] mt-6 flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm md:bottom-4" @submit.prevent="send">
        <label for="ticket-reply" class="sr-only">{{ t('ops.tickets.thread.reply') }}</label>
        <textarea
          id="ticket-reply"
          v-model="body"
          rows="3"
          :placeholder="t('ops.tickets.thread.replyPlaceholder')"
          aria-describedby="ticket-reply-hint"
          class="w-full resize-y rounded-lg bg-transparent px-1 py-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
          @keydown.enter.ctrl.prevent="send"
          @keydown.enter.meta.prevent="send"
        />
        <div class="flex items-center justify-between gap-2">
          <span id="ticket-reply-hint" class="hidden text-xs text-muted-foreground md:inline">{{ t('ops.tickets.thread.replyHint') }}</span>
          <Button type="submit" class="ml-auto h-10 md:h-8" :disabled="!body.trim() || reply.isPending.value">
            <Send /> {{ reply.isPending.value ? t('ops.tickets.thread.sending') : t('ops.tickets.thread.send') }}
          </Button>
        </div>
      </form>
    </template>
  </div>
</template>
