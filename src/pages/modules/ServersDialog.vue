<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { modulesApi } from '@/api/modules'
import type { Module } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import ServerChecks from './ServerChecks.vue'

/** On which servers an installed plugin runs. */
const props = defineProps<{ module: Module | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const open = computed({ get: () => props.module !== null, set: (v) => !v && emit('close') })
// The state changes while a server installs it.
const live = useQuery({ queryKey: computed(() => ['modules', 'one', props.module?.id]), queryFn: () => modulesApi.get(props.module!.id), enabled: open, refetchInterval: 3000, meta: { silent: true } })
const ids = ref<number[]>([])
watch(() => props.module, (m) => (ids.value = m?.nodes.map((n) => n.id) ?? []), { immediate: true })
const save = useMutation({
  mutationFn: () => modulesApi.setNodes(props.module!.id, ids.value),
  onSuccess: () => {
    toast.success(t('modules.servers.saved'))
    emit('saved')
  },
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="module ? t('modules.servers.title', { name: module.name }) : ''" :description="t('modules.servers.hint')">
    <ServerChecks v-if="module" v-model="ids" :states="live.data.value?.nodes ?? module.nodes" />
    <p class="mt-3 text-[13px] text-muted-foreground">{{ t('modules.servers.removeHint') }}</p>
    <template #footer>
      <Button variant="outline" size="lg" @click="emit('close')">{{ t('common.cancel') }}</Button>
      <Button size="lg" :disabled="save.isPending.value" @click="save.mutate()">{{ t('common.save') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
