<script setup lang="ts">
import { CircleCheck, CircleX, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Certificate, DomainCheck } from '@/api/types'
import { Button } from '@/components/ui/button'
import { statusOf } from './status'

/** One line per address: quiet when right, else what is wrong and the button that solves it. */
const props = defineProps<{ check?: DomainCheck; cert?: Certificate; checking: boolean; connected: boolean; busy?: boolean }>()
const emit = defineEmits<{ dns: []; hide: []; cert: [] }>()
const { t } = useI18n()
const s = computed(() => statusOf(props.check, props.cert, props.checking))
const icon = { checking: LoaderCircle, ok: CircleCheck, visible: CircleCheck, missing: TriangleAlert, proxy_off: TriangleAlert, proxy_on: TriangleAlert, cert: CircleX }
const quiet = computed(() => s.value === 'ok' || s.value === 'visible' || s.value === 'checking')
const tone = computed(() => (quiet.value ? (s.value === 'checking' ? 'animate-spin' : 'text-success') : s.value === 'cert' ? 'text-destructive' : 'text-warning-foreground dark:text-warning'))
const action = computed(() => (s.value === 'cert' ? 'cert' : !props.connected ? '' : s.value === 'visible' ? 'hide' : quiet.value ? '' : 'dns'))
function act() {
  if (action.value === 'cert') emit('cert')
  else if (action.value === 'hide') emit('hide')
  else emit('dns')
}
</script>

<template>
  <div v-if="s" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
    <p :class="['flex min-w-0 items-start gap-1.5', quiet ? 'text-muted-foreground' : 'text-foreground']">
      <component :is="icon[s]" :class="['mt-0.5 size-3.5 shrink-0', tone]" aria-hidden="true" />
      <span>{{ t(`domainsPlan.status.${s}`) }}<template v-if="s === 'missing' && !connected"> {{ t('domainsPlan.status.missingByHand') }}</template></span>
    </p>
    <Button v-if="action" size="sm" variant="outline" class="h-9 md:h-7" :disabled="busy" @click="act">{{ t(`domainsPlan.fix.${action === 'dns' ? s : action}`) }}</Button>
  </div>
</template>
