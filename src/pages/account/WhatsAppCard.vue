<script setup lang="ts">
import { MessageCircle } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/composables/useFormat'
import { fillTemplate } from '@/lib/ops'
import { useWaTemplate } from '@/pages/lines/whatsapp'

const { t } = useI18n()
const fmt = useFormat()
const wa = useWaTemplate()
const text = ref(wa.template.value)
watch(wa.template, (v) => (text.value = v))
const area = ref<HTMLTextAreaElement>()
const tag = (v: string) => '{' + v + '}'

/** Inserts {var} at the cursor. */
function insert(v: string) {
  const el = area.value
  if (!el) {
    text.value += tag(v)
    return
  }
  const a = el.selectionStart
  text.value = text.value.slice(0, a) + tag(v) + text.value.slice(el.selectionEnd)
  requestAnimationFrame(() => {
    el.focus()
    el.setSelectionRange(a + tag(v).length, a + tag(v).length)
  })
}

const preview = computed(() =>
  fillTemplate(text.value, {
    name: 'Maria',
    server: 'http://tv.example.com',
    url: 'http://tv.example.com',
    username: 'maria4821',
    password: 'k7m2p9qx',
    m3u: 'http://tv.example.com/get.php?username=maria4821&password=k7m2p9qx&type=m3u_plus&output=ts',
    expires: fmt.date(Date.now() + 30 * 86400_000, { dateStyle: 'short' }),
  }),
)

const save = useMutation({
  mutationFn: (v: string) => wa.save(v),
  onSuccess: (_, v) => {
    text.value = wa.template.value
    toast.success(t(v ? 'ops.profile.wa.saved' : 'ops.profile.wa.resetDone'))
  },
})
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><MessageCircle class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.profile.wa.title') }}</CardTitle>
      <CardDescription>{{ t('ops.profile.wa.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="grid gap-5 lg:grid-cols-2">
      <div class="flex flex-col gap-2">
        <label for="wa-template" class="text-sm font-medium">{{ t('ops.profile.wa.message') }}</label>
        <textarea
          id="wa-template"
          ref="area"
          v-model="text"
          rows="8"
          aria-describedby="wa-vars"
          class="w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
        <div id="wa-vars" class="flex flex-wrap items-center gap-1.5">
          <span class="text-xs text-muted-foreground">{{ t('ops.profile.wa.insert') }}</span>
          <button
            v-for="v in wa.VARS"
            :key="v"
            type="button"
            class="h-8 rounded-full border bg-muted/40 px-2.5 font-mono text-xs hover:bg-muted"
            :aria-label="t('ops.profile.wa.insertVar', { name: t(`ops.profile.wa.vars.${v}`) })"
            @click="insert(v)"
          >
            {{ tag(v) }}
          </button>
        </div>
      </div>
      <div class="flex flex-col gap-2">
        <span class="text-sm font-medium">{{ t('ops.profile.wa.preview') }}</span>
        <div class="rounded-2xl rounded-tr-sm bg-success/12 px-3 py-2 text-sm break-words whitespace-pre-wrap ring-1 ring-success/20">{{ preview }}</div>
        <p class="text-xs text-muted-foreground">{{ t('ops.profile.wa.serverNote') }}</p>
      </div>
    </CardContent>
    <CardFooter class="mt-1 justify-end gap-2">
      <Button variant="outline" class="h-10 flex-1 sm:h-8 sm:flex-none" :disabled="save.isPending.value" @click="save.mutate('')">{{ t('ops.profile.wa.reset') }}</Button>
      <Button class="h-10 flex-1 sm:h-8 sm:flex-none" :disabled="save.isPending.value" @click="save.mutate(text)">{{ t('ops.profile.wa.save') }}</Button>
    </CardFooter>
  </Card>
</template>
